import type { Table } from "dexie";
import type { FitnessDB } from "../db";

/**
 * Local-first Sync: IndexedDB bleibt die Quelle für die App. Änderungen werden über
 * Hashes je Zeile erkannt (kein Eingriff in die Repositories nötig), Löschungen über
 * Zeilen, die seit dem letzten Sync lokal verschwunden sind.
 *
 * Konfliktregel: Eine lokal seit dem letzten Sync geänderte Zeile gewinnt und wird
 * hochgeladen. Zeilen, die lokal nie synchronisiert wurden (z. B. Startdaten auf einem
 * neuen Gerät), werden vom Server überschrieben.
 */

export interface RemoteRow {
  tbl: string;
  id: string;
  data: Record<string, unknown> | null;
  deleted: boolean;
  updated_at: string;
}

export interface RemoteAdapter {
  userId(): Promise<string>;
  /** Alle Zeilen mit updated_at > since (oder alle), aufsteigend sortiert. */
  pull(since: string | null): Promise<RemoteRow[]>;
  push(rows: Omit<RemoteRow, "updated_at">[]): Promise<void>;
  uploadBlob(path: string, data: ArrayBuffer, mimeType: string): Promise<void>;
  downloadBlob(path: string): Promise<ArrayBuffer>;
  removeBlob(path: string): Promise<void>;
}

/** Synchronisierte Tabellen. `meta` (Seed-Stand) und `syncState` bleiben lokal. */
export const SYNC_TABLES = [
  "devices",
  "deviceImages",
  "exercises",
  "exerciseSettings",
  "templates",
  "templateSlots",
  "sessions",
  "sessionExercises",
  "sets",
  "settings",
  "profile",
  "ingredients",
  "foodPrefs",
  "exclusions",
  "dishes",
  "mealPlans",
  "mealTemplates",
  "prepProgress",
  "shoppingChecks",
  "freestyleLogs",
  "weightLogs",
  "measurements",
  "progressPhotos",
  "adjustments",
  "cardioSessions",
  "dailyMetrics",
] as const;
type SyncTable = (typeof SYNC_TABLES)[number];

/** Tabellen mit Binärdaten (Feld `data: ArrayBuffer`) – Bild liegt im privaten Storage. */
const BLOB_TABLES = new Set<string>(["deviceImages", "progressPhotos"]);

type Row = Record<string, unknown> & { id?: string };

function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object" && !(v instanceof ArrayBuffer)) {
    return Object.fromEntries(
      Object.keys(v as object)
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => [k, stable((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/** Serverform einer lokalen Zeile (Binärdaten ersetzt durch Pfad und Grösse). */
export function toRemoteData(tbl: string, row: Row, userId: string): Record<string, unknown> {
  if (!BLOB_TABLES.has(tbl)) return stable(row) as Record<string, unknown>;
  const { data, ...rest } = row as Row & { data: ArrayBuffer };
  return stable({ ...rest, byteLength: data.byteLength, blobPath: `${userId}/${tbl}/${row.id}` }) as Record<string, unknown>;
}

/** Hash ohne nutzerabhängigen Pfad, damit lokale und Serverzeilen vergleichbar sind. */
export function hashRemoteData(data: Record<string, unknown>): string {
  const { blobPath: _ignored, ...rest } = data;
  void _ignored;
  return fnv1a(JSON.stringify(stable(rest)));
}

const keyOf = (tbl: string, id: string) => `${tbl}:${id}`;

export interface SyncResult {
  pulled: number;
  pushed: number;
  deleted: number;
}

export async function runSync(db: FitnessDB, remote: RemoteAdapter): Promise<SyncResult> {
  const userId = await remote.userId();
  const meta = async (k: string) => (await db.meta.get(k))?.value as string | undefined;
  if ((await meta("syncUser")) !== userId) {
    await db.syncState.clear();
    await db.meta.delete("syncCursor");
    await db.meta.put({ key: "syncUser", value: userId });
  }
  const table = (t: string) => (db as unknown as Record<string, Table<Row, string>>)[t];
  const localHash = (tbl: string, row: Row) => hashRemoteData(toRemoteData(tbl, row, userId));
  const result: SyncResult = { pulled: 0, pushed: 0, deleted: 0 };

  // 1. Pull
  const cursor = (await meta("syncCursor")) ?? null;
  // 10 Min. Überlappung: Zeilen aus gleichzeitig laufenden Transaktionen gehen nicht verloren.
  const rows = await remote.pull(cursor ? new Date(Date.parse(cursor) - 600_000).toISOString() : null);
  let maxCursor = cursor;
  for (const r of rows) {
    if (!maxCursor || r.updated_at > maxCursor) maxCursor = r.updated_at;
    if (!(SYNC_TABLES as readonly string[]).includes(r.tbl)) continue;
    const key = keyOf(r.tbl, r.id);
    const t = table(r.tbl);
    const local = await t.get(r.id);
    const st = await db.syncState.get(key);
    const lh = local ? localHash(r.tbl, local) : null;
    const dirty = st ? lh !== st.hash : false;
    if (dirty) continue; // lokale Änderung gewinnt, wird unten hochgeladen
    if (r.deleted || !r.data) {
      if (local) {
        await t.delete(r.id);
        result.deleted++;
      }
      await db.syncState.delete(key);
      continue;
    }
    const rh = hashRemoteData(r.data);
    if (lh !== rh) {
      const { blobPath, byteLength: _b, ...rest } = r.data as Row & { blobPath?: string; byteLength?: number };
      void _b;
      const row: Row = BLOB_TABLES.has(r.tbl) && blobPath ? { ...rest, data: await remote.downloadBlob(blobPath) } : r.data;
      await t.put(row);
      result.pulled++;
    }
    await db.syncState.put({ key, hash: rh });
  }
  if (maxCursor) await db.meta.put({ key: "syncCursor", value: maxCursor });

  // 2. Push (neu/geändert und gelöscht)
  const present = new Set<string>();
  const batch: Omit<RemoteRow, "updated_at">[] = [];
  const states: { key: string; hash: string }[] = [];
  for (const tbl of SYNC_TABLES as readonly SyncTable[]) {
    const all = await table(tbl).toArray();
    for (const row of all) {
      const id = String(row.id ?? (row as { key?: string }).key);
      const key = keyOf(tbl, id);
      present.add(key);
      const data = toRemoteData(tbl, row, userId);
      const h = hashRemoteData(data);
      const st = await db.syncState.get(key);
      if (st?.hash === h) continue;
      if (BLOB_TABLES.has(tbl)) {
        const r = row as Row & { data: ArrayBuffer; mimeType: string };
        await remote.uploadBlob(data.blobPath as string, r.data, r.mimeType);
      }
      batch.push({ tbl, id, data, deleted: false });
      states.push({ key, hash: h });
    }
  }
  const gone = (await db.syncState.toArray()).filter((s) => !present.has(s.key));
  for (const s of gone) {
    const i = s.key.indexOf(":");
    const tbl = s.key.slice(0, i);
    const id = s.key.slice(i + 1);
    if (BLOB_TABLES.has(tbl)) await remote.removeBlob(`${userId}/${tbl}/${id}`).catch(() => undefined);
    batch.push({ tbl, id, data: null, deleted: true });
  }
  for (let i = 0; i < batch.length; i += 500) await remote.push(batch.slice(i, i + 500));
  await db.syncState.bulkPut(states);
  await db.syncState.bulkDelete(gone.map((g) => g.key));
  result.pushed = batch.length;
  return result;
}
