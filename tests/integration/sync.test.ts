import { describe, expect, it } from "vitest";
import { freshRepos } from "../helpers";
import { runSync, type RemoteAdapter, type RemoteRow } from "@/data/sync/engine";

/** In-Memory-Server mit Serverzeit wie Supabase (updated_at bei jedem Schreiben neu). */
function fakeServer() {
  const rows = new Map<string, RemoteRow>();
  const blobs = new Map<string, ArrayBuffer>();
  let clock = Date.parse("2026-11-28T10:00:00Z");
  const adapter = (userId: string): RemoteAdapter => ({
    async userId() {
      return userId;
    },
    async pull(since) {
      return [...rows.values()].filter((r) => !since || r.updated_at > since).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    },
    async push(batch) {
      for (const r of batch) rows.set(`${r.tbl}:${r.id}`, { ...r, updated_at: new Date((clock += 1000)).toISOString() });
    },
    async uploadBlob(path, data) {
      blobs.set(path, data.slice(0));
    },
    async downloadBlob(path) {
      return blobs.get(path)!.slice(0);
    },
    async removeBlob(path) {
      blobs.delete(path);
    },
  });
  return { rows, blobs, adapter };
}

describe("Sync", () => {
  it("Gerät 1 → Server → Gerät 2: Gerät 2 übernimmt Serverstand statt eigener Startdaten", async () => {
    const server = fakeServer();
    const a = await freshRepos();
    await a.devices.update("dev-neck-shrug", { ...(await a.devices.get("dev-neck-shrug"))!, loadingType: "plate_loaded", availablePlatesKg: [5, 10] } as never);
    await a.body.logWeight("2026-11-28", 158.4);
    await a.body.addPhoto("2026-11-28", new Uint8Array([1, 2, 3]).buffer, "image/png");
    const r1 = await runSync(a.db, server.adapter("u1"));
    expect(r1.pushed).toBeGreaterThan(50);
    expect(server.blobs.size).toBe(1);

    const b = await freshRepos();
    const r2 = await runSync(b.db, server.adapter("u1"));
    expect((await b.devices.get("dev-neck-shrug"))!.loadingType).toBe("plate_loaded");
    expect((await b.body.weights())[0].kg).toBe(158.4);
    const photos = await b.body.photos();
    expect(new Uint8Array(photos[0].data)).toEqual(new Uint8Array([1, 2, 3]));
    expect(r2.pushed).toBe(0); // nichts Eigenes hochzuladen

    // Zweiter Lauf ohne Änderungen: nichts zu tun
    expect(await runSync(a.db, server.adapter("u1"))).toMatchObject({ pulled: 0, pushed: 0 });
  });

  it("Änderungen und Löschungen werden übertragen; lokale Änderung gewinnt", async () => {
    const server = fakeServer();
    const a = await freshRepos();
    const b = await freshRepos();
    await a.body.logWeight("2026-11-27", 160);
    await a.body.logWeight("2026-11-28", 159);
    await runSync(a.db, server.adapter("u1"));
    await runSync(b.db, server.adapter("u1"));
    expect(await b.body.weights()).toHaveLength(2);

    await b.body.deleteWeight("2026-11-27");
    await b.body.logWeight("2026-11-28", 158);
    await runSync(b.db, server.adapter("u1"));

    await a.body.logWeight("2026-11-28", 157); // Konflikt: Gerät a hat ebenfalls geändert
    await runSync(a.db, server.adapter("u1"));
    const wa = await a.body.weights();
    expect(wa.map((w) => w.id)).toEqual(["2026-11-28"]);
    expect(wa[0].kg).toBe(157); // lokal gewinnt

    await runSync(b.db, server.adapter("u1"));
    expect((await b.body.weights())[0].kg).toBe(157);
  });

  it("Kontowechsel setzt den Sync-Stand zurück", async () => {
    const server = fakeServer();
    const a = await freshRepos();
    await runSync(a.db, server.adapter("u1"));
    expect(await a.db.syncState.count()).toBeGreaterThan(0);
    await runSync(a.db, server.adapter("u2"));
    expect((await a.db.meta.get("syncUser"))!.value).toBe("u2");
  });
});
