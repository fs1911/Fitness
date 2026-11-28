import {
  type CardioInput,
  type CardioSession,
  type DailyMetric,
  DEFAULT_ZONE2,
  LIMITS,
  cardioInputSchema,
  cardioWeek,
  isDuplicate,
  mergeCardio,
  zone2Bounds,
} from "@/domain/cardio";
import type { GarminImport } from "@/domain/garmin";
import { type FitnessDB, newId, nowIso } from "../db";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ImportPreviewRow {
  input: CardioInput;
  /** Bereits vorhandene Einheit, mit der zusammengeführt würde. */
  duplicateOf?: CardioSession;
  error?: string;
}

function validate(input: CardioInput): CardioInput {
  const r = cardioInputSchema.safeParse(input);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(" · "));
  return r.data as CardioInput;
}

export function createCardioRepository(db: FitnessDB) {
  const repo = {
    async list(): Promise<CardioSession[]> {
      return (await db.cardioSessions.toArray()).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    },

    /** Speichert eine Einheit; ist sie ein Duplikat (Start ±2 Min., ähnliche Dauer), wird zusammengeführt. */
    async save(raw: CardioInput): Promise<{ id: string; merged: boolean }> {
      const input = validate(raw);
      return db.transaction("rw", db.cardioSessions, async () => {
        const all = await db.cardioSessions.toArray();
        const dup = all.find((s) => isDuplicate(s, input));
        if (dup) {
          await db.cardioSessions.put({ ...mergeCardio(dup, input), updatedAt: nowIso() });
          return { id: dup.id, merged: true };
        }
        const now = nowIso();
        const id = newId();
        await db.cardioSessions.add({ ...input, id, createdAt: now, updatedAt: now });
        return { id, merged: false };
      });
    },

    async update(id: string, raw: CardioInput) {
      const input = validate(raw);
      const cur = await db.cardioSessions.get(id);
      if (!cur) throw new Error("Einheit nicht gefunden.");
      await db.cardioSessions.put({ ...cur, ...input, id, updatedAt: nowIso() });
    },

    remove(id: string) {
      return db.cardioSessions.delete(id);
    },

    /** Vorschau eines Imports: Validierung und Duplikatprüfung, ohne zu speichern. */
    async previewImport(inputs: CardioInput[]): Promise<ImportPreviewRow[]> {
      const all = await db.cardioSessions.toArray();
      return inputs.map((input) => {
        const r = cardioInputSchema.safeParse(input);
        if (!r.success) return { input, error: r.error.issues.map((i) => i.message).join(" · ") };
        return { input, duplicateOf: all.find((s) => isDuplicate(s, input)) };
      });
    },

    /** Übernimmt gültige Zeilen (Duplikate werden zusammengeführt). */
    async importRows(rows: ImportPreviewRow[]) {
      let added = 0;
      let merged = 0;
      for (const r of rows) {
        if (r.error) continue;
        const res = await repo.save(r.input);
        if (res.merged) merged++;
        else added++;
      }
      return { added, merged };
    },

    /** Übernimmt einen Garmin-Abruf ohne Vorschau: Duplikate werden ergänzt, Tageswerte gespeichert. */
    async importGarmin(data: GarminImport, today: string) {
      const rows = await repo.previewImport(data.activities);
      const res = await repo.importRows(rows);
      for (const d of data.days) {
        if (d.steps !== undefined || d.restingHr !== undefined) await repo.logMetric(d.date, { steps: d.steps, restingHr: d.restingHr }, "garmin");
      }
      await db.meta.put({ key: "garminLastFetch", value: today });
      return res;
    },

    async lastGarminFetch(): Promise<string | undefined> {
      return (await db.meta.get("garminLastFetch"))?.value;
    },

    async metrics(): Promise<DailyMetric[]> {
      return (await db.dailyMetrics.toArray()).sort((a, b) => a.id.localeCompare(b.id));
    },

    async logMetric(date: string, m: Pick<DailyMetric, "steps" | "restingHr" | "sleepMin">, source: DailyMetric["source"] = "manuell") {
      if (!DATE.test(date)) throw new Error("Ungültiges Datum.");
      if (m.steps === undefined && m.restingHr === undefined && m.sleepMin === undefined) throw new Error("Mindestens einen Wert eingeben.");
      if (m.steps !== undefined && !(Number.isInteger(m.steps) && m.steps >= LIMITS.steps[0] && m.steps <= LIMITS.steps[1])) {
        throw new Error("Schritte: 0 bis 100'000.");
      }
      if (m.restingHr !== undefined && !(m.restingHr >= LIMITS.restingHr[0] && m.restingHr <= LIMITS.restingHr[1])) {
        throw new Error("Ruhepuls: 30 bis 120.");
      }
      const cur = await db.dailyMetrics.get(date);
      await db.dailyMetrics.put({ ...cur, ...m, id: date, source, updatedAt: nowIso() });
    },

    deleteMetric(date: string) {
      return db.dailyMetrics.delete(date);
    },

    /** Zone-2-Grenzen aus Geburtsjahr (Profil) und Einstellungen; ohne Profil: null. */
    async zone2(now = new Date()) {
      const [profile, settings] = await Promise.all([db.profile.get("me"), db.settings.get("user")]);
      if (!profile) return null;
      const age = now.getFullYear() - profile.birthYear;
      const low = settings?.zone2LowPct ?? DEFAULT_ZONE2.lowPct;
      const high = settings?.zone2HighPct ?? DEFAULT_ZONE2.highPct;
      return { age, lowPct: low, highPct: high, ...zone2Bounds(age, low, high) };
    },

    async week(weekStart: Date) {
      const [sessions, metrics, z2] = await Promise.all([repo.list(), repo.metrics(), repo.zone2()]);
      if (!z2) return null;
      return { ...cardioWeek(sessions, metrics, weekStart, z2), bounds: z2 };
    },
  };
  return repo;
}
