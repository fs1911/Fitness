import { describe, expect, it } from "vitest";
import { freshRepos, logSet, sessionExerciseFor, setNormalPhase } from "../helpers";
import { ensureSeeded, MIGRATION_HIP, MIGRATION_HIP_LABELS, MIGRATION_LAT_VARIANTS, MIGRATION_PLAN_V2, MIGRATION_SHOULDERS, TEMPLATE_A_ID, TEMPLATE_B_ID } from "@/data/seed/seed";
import { SEED_DEVICES } from "@/data/seed/seedData";
import { ActiveSessionExistsError, SetsWouldBeLostError } from "@/data/repositories/sessions";
import { computeVolume } from "@/domain/metrics";
import { totalPlateWeight } from "@/domain/plates";
import { SPLIT_MUSCLE_GROUPS } from "@/domain/types";
import { FitnessDB } from "@/data/db";
import { createRepositories } from "@/data";

describe("Vorbereitete Daten beim ersten Start", () => {
  it("alle 20 vorbereiteten Geräte sind vorhanden, ohne erfundene Modellnummern", async () => {
    const r = await freshRepos();
    const devices = await r.devices.list();
    expect(devices).toHaveLength(20);
    for (const d of SEED_DEVICES) expect(devices.find((x) => x.id === d.id)).toBeTruthy();
    expect(devices.every((d) => d.model === undefined && d.series === undefined)).toBe(true);
    // Bekannte Cybex-Geräte als Cybex, neue Geräte ohne geratene Marke
    expect((await r.devices.get("dev-chest-press"))!.brand).toBe("Cybex");
    expect((await r.devices.get("dev-lateral-raise"))!.brand).toBe("Offen");
    // Jedes Gerät hat eine eigene Illustration – nicht dasselbe Bild für alle.
    expect(new Set(devices.map((d) => d.illustrationKey)).size).toBe(20);
  });

  it("Seed ist idempotent", async () => {
    const r = await freshRepos();
    const { ensureSeeded } = await import("@/data/seed/seed");
    expect(await ensureSeeded(r.db)).toBe(false);
    expect(await r.db.devices.count()).toBe(20);
  });

  it("alle Übungen in Training A und B besitzen eine gültige Gerätezuordnung und passende Muskelgruppen", async () => {
    const r = await freshRepos();
    for (const tplId of [TEMPLATE_A_ID, TEMPLATE_B_ID]) {
      const tpl = (await r.templates.get(tplId))!;
      const slots = await r.templates.slots(tplId);
      for (const slot of slots) {
        for (const exId of [slot.exerciseId, ...slot.alternativeExerciseIds]) {
          const ex = (await r.exercises.get(exId))!;
          expect(await r.devices.get(ex.deviceId)).toBeTruthy();
          expect(SPLIT_MUSCLE_GROUPS[tpl.split]).toContain(ex.muscleGroup);
        }
      }
    }
  });

  it("Training A und B folgen dem 4-Tage-Plan (Reihenfolge, Sätze, Wdh., Pausen)", async () => {
    const r = await freshRepos();
    const a = await r.templates.slots(TEMPLATE_A_ID);
    expect(a.map((s) => [s.exerciseId, s.targetSets, s.targetRepsMin, s.targetRepsMax, s.restSeconds])).toEqual([
      ["ex-chest-press", 3, 6, 10, 150],
      ["ex-lat-pulldown", 3, 8, 12, 120],
      ["ex-row", 3, 8, 12, 120],
      ["ex-shoulder-press", 3, 8, 12, 120],
      ["ex-butterfly", 2, 12, 15, 90],
      ["ex-lateral-raise", 3, 12, 15, 90],
      ["ex-reverse-butterfly", 2, 12, 15, 90],
      ["ex-biceps-curl", 3, 10, 12, 90],
      ["ex-triceps-pushdown", 3, 10, 12, 90],
      ["ex-neck-shrug", 2, 12, 15, 60],
    ]);
    expect(a[1].alternativeExerciseIds).toEqual(["ex-lat-cable"]);
    expect(a[8].alternativeExerciseIds).toEqual(["ex-triceps-extension"]);
    const b = await r.templates.slots(TEMPLATE_B_ID);
    expect(b[0].alternativeExerciseIds).toEqual(["ex-leg-press-plates"]);
    expect(b.map((s) => [s.exerciseId, s.targetSets, s.targetRepsMin, s.targetRepsMax, s.restSeconds])).toEqual([
      ["ex-leg-press-stack", 4, 8, 12, 150],
      ["ex-leg-curl", 3, 8, 12, 120],
      ["ex-leg-extension", 3, 10, 15, 90],
      ["ex-hip-abduction", 2, 12, 15, 60],
      ["ex-hip-adduction", 2, 12, 15, 60],
      ["ex-back-extension", 2, 10, 12, 90],
      ["ex-calf-raise", 4, 10, 15, 60],
      ["ex-crunch", 3, 12, 15, 60],
    ]);
  });

  it("Ausführungshinweise, Wochenplan und Programmstart sind gesetzt", async () => {
    const r = await freshRepos();
    expect((await r.exercises.get("ex-chest-press"))!.cues!.length).toBeGreaterThan(0);
    const settings = await r.settings.get();
    expect(settings.weekPlan).toEqual(["frei", "A", "B", "cardio", "A", "B", "frei"]);
    expect(settings.programStartDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(settings.deloadAfterWeeks).toBe(7);
  });
});

describe("Geräte", () => {
  it("Gerät anlegen, bearbeiten und archivieren", async () => {
    const r = await freshRepos();
    const d = await r.devices.create({ name: "Cybex Testgerät", muscleGroup: "brust", loadingType: "selectorized" });
    await r.devices.update(d.id, {
      name: "Cybex Testgerät 2",
      model: "Echtes Modell",
      muscleGroup: "brust",
      loadingType: "selectorized",
      weightIncrementKg: 5,
    });
    const updated = (await r.devices.get(d.id))!;
    expect(updated.name).toBe("Cybex Testgerät 2");
    expect(updated.model).toBe("Echtes Modell");
    expect(updated.weightIncrementKg).toBe(5);
    await r.devices.archive(d.id);
    expect((await r.devices.list()).find((x) => x.id === d.id)).toBeUndefined();
    expect((await r.devices.list({ includeArchived: true })).find((x) => x.id === d.id)).toBeTruthy();
  });

  it("lehnt leere Namen und negative Gewichte ab", async () => {
    const r = await freshRepos();
    await expect(r.devices.create({ name: " ", muscleGroup: "brust", loadingType: "selectorized" })).rejects.toThrow();
    await expect(
      r.devices.create({ name: "X", muscleGroup: "brust", loadingType: "selectorized", weightIncrementKg: -1 }),
    ).rejects.toThrow();
  });

  it("Bild-Upload wird persistent gespeichert und ist austauschbar", async () => {
    const r = await freshRepos();
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]).buffer;
    await r.devices.setUploadedImage("dev-chest-press", bytes, "image/png", "foto.png");
    const d = (await r.devices.get("dev-chest-press"))!;
    expect(d.image.kind).toBe("upload");
    const blobId = (d.image as { blobId: string }).blobId;
    const stored = await r.devices.getImage(blobId);
    expect(new Uint8Array(stored!.data)).toEqual(new Uint8Array(bytes));

    // Neu öffnen (= App neu geladen) → Bild weiterhin vorhanden
    const reopened = new FitnessDB(r.db.name);
    await reopened.open();
    expect(await createRepositories(reopened).devices.getImage(blobId)).toBeTruthy();

    // Austauschen löscht das alte Bild
    await r.devices.setUploadedImage("dev-chest-press", new Uint8Array([1]).buffer, "image/jpeg");
    expect(await r.devices.getImage(blobId)).toBeUndefined();
  });

  it("externe Bild-URL nur mit Quellenangabe", async () => {
    const r = await freshRepos();
    await expect(r.devices.setImageUrl("dev-row", "https://example.com/x.jpg", "")).rejects.toThrow();
    await r.devices.setImageUrl("dev-row", "https://example.com/x.jpg", "Eigenes Foto", "privat");
    expect((await r.devices.get("dev-row"))!.image).toEqual({
      kind: "url",
      url: "https://example.com/x.jpg",
      source: "Eigenes Foto",
      license: "privat",
    });
  });

  it("archivierte Geräte bleiben in der Trainingshistorie auflösbar", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const se = await sessionExerciseFor(r, s.id, "ex-chest-press");
    await logSet(r, se.id, 0, 40, 10);
    await r.sessions.complete(s.id);
    await r.devices.archive("dev-chest-press");
    const ses = await r.sessions.exercises(s.id);
    const device = await r.devices.get(ses[0].deviceId);
    expect(device?.name).toBe("Cybex Brustpresse");
    expect(ses[0].snapshot.deviceName).toBe("Cybex Brustpresse");
  });
});

describe("Trainingsvorlagen", () => {
  it("Positionen hinzufügen, umsortieren, bearbeiten, deaktivieren und entfernen", async () => {
    const r = await freshRepos();
    const ex = await r.exercises.create({ name: "Schrägbank", muscleGroup: "brust", deviceId: "dev-chest-press" });
    const slot = await r.templates.addSlot(TEMPLATE_A_ID, {
      exerciseId: ex.id,
      targetSets: 4,
      targetRepsMin: 8,
      targetRepsMax: 10,
      restSeconds: 120,
    });
    let slots = await r.templates.slots(TEMPLATE_A_ID);
    expect(slots.at(-1)!.id).toBe(slot.id);
    await r.templates.moveSlot(slot.id, -1);
    slots = await r.templates.slots(TEMPLATE_A_ID);
    expect(slots.at(-2)!.id).toBe(slot.id);
    await r.templates.updateSlot(slot.id, { targetSets: 5, active: false });
    expect((await r.db.templateSlots.get(slot.id))!.targetSets).toBe(5);
    await r.templates.removeSlot(slot.id);
    slots = await r.templates.slots(TEMPLATE_A_ID);
    expect(slots).toHaveLength(10);
    expect(slots.map((s) => s.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("verhindert Übungen fremder Muskelgruppen (verbindlicher Split)", async () => {
    const r = await freshRepos();
    await expect(
      r.templates.addSlot(TEMPLATE_B_ID, { exerciseId: "ex-chest-press", targetSets: 3, targetRepsMin: 8, targetRepsMax: 10 }),
    ).rejects.toThrow();
  });

  it("Vorlagenänderungen verändern abgeschlossene Einheiten nicht", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const se = await sessionExerciseFor(r, s.id, "ex-chest-press");
    await logSet(r, se.id, 0, 40, 10);
    await r.sessions.complete(s.id);
    const before = JSON.stringify({ ses: await r.sessions.exercises(s.id), sets: await r.sessions.sets(s.id) });

    const slots = await r.templates.slots(TEMPLATE_A_ID);
    await r.templates.updateSlot(slots[0].id, { targetSets: 6, targetRepsMin: 4, targetRepsMax: 6 });
    await r.templates.removeSlot(slots[1].id);
    await r.exercises.update("ex-chest-press", { name: "Umbenannt" });
    await r.devices.update("dev-chest-press", { name: "Neuer Name", muscleGroup: "brust", loadingType: "selectorized" });

    const after = JSON.stringify({ ses: await r.sessions.exercises(s.id), sets: await r.sessions.sets(s.id) });
    expect(after).toBe(before);
    expect((await r.sessions.exercises(s.id))[0].snapshot.exerciseName).toBe("Brustpressen");
  });
});

describe("Training durchführen", () => {
  it("Starten, Sätze erfassen, abschliessen – ohne Doppelabschluss", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const ses = await r.sessions.exercises(s.id);
    expect(ses).toHaveLength(10);
    const expected = (await r.templates.slots(TEMPLATE_A_ID)).reduce((n, x) => n + Math.max(1, x.targetSets - 1), 0);
    expect((await r.sessions.sets(s.id)).length).toBe(expected); // Einstiegswoche: je 1 Satz weniger
    await logSet(r, ses[0].id, 0, 42.5, 10);
    await logSet(r, ses[0].id, 1, 42.5, 9);

    await expect(r.sessions.start(TEMPLATE_B_ID)).rejects.toBeInstanceOf(ActiveSessionExistsError);

    expect(await r.sessions.complete(s.id)).toBe(true);
    expect(await r.sessions.complete(s.id)).toBe(false);
    expect(await r.sessions.abort(s.id)).toBe(false);
    const done = (await r.sessions.get(s.id))!;
    expect(done.status).toBe("completed");
    expect(done.endedAt).toBeTruthy();
    // Leere Satzzeilen wurden entfernt, erfasste bleiben.
    expect(await r.sessions.sets(s.id)).toHaveLength(2);
  });

  it("gleichzeitige Abschlüsse führen nur einmal zum Abschluss", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const results = await Promise.all([r.sessions.complete(s.id), r.sessions.complete(s.id)]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("laufendes Training wird nach erneutem Öffnen der Datenbank wiederhergestellt", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_B_ID);
    const se = (await r.sessions.exercises(s.id))[1];
    const set = (await r.db.sets.where("sessionExerciseId").equals(se.id).sortBy("index"))[0];
    await r.sessions.updateSet(set.id, { weightKg: 35, reps: 12 });
    await r.sessions.pause(s.id);
    r.db.close();

    const reopened = createRepositories(new FitnessDB(r.db.name));
    const active = await reopened.sessions.getActive();
    expect(active?.id).toBe(s.id);
    expect(active?.status).toBe("paused");
    const restored = await reopened.db.sets.get(set.id);
    expect(restored).toMatchObject({ weightKg: 35, reps: 12, completed: false });
    await reopened.sessions.resume(s.id);
    expect((await reopened.sessions.get(s.id))!.status).toBe("in_progress");
  });

  it("validiert Satzwerte", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const set = (await r.sessions.sets(s.id))[0];
    await expect(r.sessions.updateSet(set.id, { weightKg: -5 })).rejects.toThrow();
    await expect(r.sessions.updateSet(set.id, { reps: 2.5 })).rejects.toThrow();
    await expect(r.sessions.updateSet(set.id, { completed: true })).rejects.toThrow();
  });

  it("vorherigen Satz übernehmen und Sätze hinzufügen/entfernen", async () => {
    const r = await freshRepos();
    await setNormalPhase(r);
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const se = (await r.sessions.exercises(s.id))[0];
    await logSet(r, se.id, 0, 50, 10);
    const sets = await r.db.sets.where("sessionExerciseId").equals(se.id).sortBy("index");
    await r.sessions.copyPreviousSet(sets[1].id);
    expect(await r.db.sets.get(sets[1].id)).toMatchObject({ weightKg: 50, reps: 10, completed: false });
    const added = await r.sessions.addSet(se.id);
    expect(added.index).toBe(3);
    await r.sessions.removeSet(sets[0].id);
    const remaining = await r.db.sets.where("sessionExerciseId").equals(se.id).sortBy("index");
    expect(remaining.map((x) => x.index)).toEqual([0, 1, 2]);
  });

  it("Übung überspringen und Training abbrechen wird klar gekennzeichnet", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const se = (await r.sessions.exercises(s.id))[0];
    await r.sessions.setExerciseStatus(se.id, "skipped");
    expect((await r.db.sessionExercises.get(se.id))!.status).toBe("skipped");
    await r.sessions.abort(s.id);
    expect((await r.sessions.get(s.id))!.status).toBe("aborted");
  });
});

describe("Letzte Werte", () => {
  it("zeigt die letzte abgeschlossene Durchführung, nicht abgebrochene", async () => {
    const r = await freshRepos();
    const s1 = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s1.id, "ex-row")).id, 0, 45, 10);
    await r.sessions.complete(s1.id);
    const s2 = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s2.id, "ex-row")).id, 0, 90, 10);
    await r.sessions.abort(s2.id);
    const s3 = await r.sessions.start(TEMPLATE_A_ID);
    const last = await r.sessions.lastPerformance("ex-row", "dev-row", s3.id);
    expect(last?.session.id).toBe(s1.id);
    expect(last?.sets[0].weightKg).toBe(45);
  });

  it("Bauchübung zeigt ihre letzten Werte unabhängig von Training A oder B", async () => {
    const r = await freshRepos();
    const a = await r.sessions.start(TEMPLATE_A_ID);
    await r.sessions.addExercise(a.id, "ex-crunch"); // Bauch ist im neuen Plan nur in B – manuell in A ergänzt
    await logSet(r, (await sessionExerciseFor(r, a.id, "ex-crunch")).id, 0, 30, 15);
    await r.sessions.complete(a.id);
    const b = await r.sessions.start(TEMPLATE_B_ID);
    const crunchB = await sessionExerciseFor(r, b.id, "ex-crunch");
    const lastInB = await r.sessions.lastPerformance(crunchB.exerciseId, crunchB.deviceId, b.id);
    expect(lastInB?.session.split).toBe("A");
    expect(lastInB?.sets[0].weightKg).toBe(30);
    await logSet(r, crunchB.id, 0, 35, 12);
    await r.sessions.complete(b.id);
    const a2 = await r.sessions.start(TEMPLATE_A_ID);
    await r.sessions.addExercise(a2.id, "ex-crunch");
    const lastInA = await r.sessions.lastPerformance("ex-crunch", "dev-abdominal", a2.id);
    expect(lastInA?.session.split).toBe("B");
    expect(lastInA?.sets[0].weightKg).toBe(35);
  });

  it("letzte Werte als Vorschlag übernehmen – Sätze bleiben offen", async () => {
    const r = await freshRepos();
    const s1 = await r.sessions.start(TEMPLATE_A_ID);
    const se1 = await sessionExerciseFor(r, s1.id, "ex-lat-pulldown");
    for (let i = 0; i < 4; i++) await logSet(r, se1.id, i, 50 + i, 10);
    await r.sessions.complete(s1.id);
    const s2 = await r.sessions.start(TEMPLATE_A_ID);
    const se2 = await sessionExerciseFor(r, s2.id, "ex-lat-pulldown");
    expect(await r.sessions.applyLastValues(se2.id)).toBe(4);
    const sets = await r.db.sets.where("sessionExerciseId").equals(se2.id).sortBy("index");
    expect(sets.map((s) => s.weightKg)).toEqual([50, 51, 52, 53]);
    expect(sets.every((s) => !s.completed)).toBe(true);
    // Einheit abbrechen → Vorschläge erscheinen nicht als Leistung
    await r.sessions.abort(s2.id);
    expect((await r.sessions.lastPerformance("ex-lat-pulldown", "dev-lat-pulldown"))!.session.id).toBe(s1.id);
  });
});

describe("Butterfly / Reverse Butterfly", () => {
  it("führen getrennte Übungshistorien", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s.id, "ex-butterfly")).id, 0, 40, 12);
    await logSet(r, (await sessionExerciseFor(r, s.id, "ex-reverse-butterfly")).id, 0, 25, 15);
    await r.sessions.complete(s.id);
    const fly = await r.progress.seriesForExercise("ex-butterfly");
    const rev = await r.progress.seriesForExercise("ex-reverse-butterfly");
    expect(fly[0].points[0].topWeight).toBe(40);
    expect(rev[0].points[0].topWeight).toBe(25);
    expect(fly).toHaveLength(1);
    expect(rev).toHaveLength(1);
  });

  it("ein gemeinsames physisches Gerät kann beide Übungen bedienen – mit getrennten Einstellungen und Werten", async () => {
    const r = await freshRepos();
    await r.exercises.update("ex-reverse-butterfly", { deviceId: "dev-pec-fly" });
    await r.exercises.saveSetting("ex-butterfly", "dev-pec-fly", { seatHeight: "4", startPosition: "2" });
    await r.exercises.saveSetting("ex-reverse-butterfly", "dev-pec-fly", { seatHeight: "6", startPosition: "7" });
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const fly = await sessionExerciseFor(r, s.id, "ex-butterfly");
    const rev = await sessionExerciseFor(r, s.id, "ex-reverse-butterfly");
    expect(fly.deviceId).toBe("dev-pec-fly");
    expect(rev.deviceId).toBe("dev-pec-fly");
    expect(fly.snapshot.settingsText).toContain("Sitzhöhe: 4");
    expect(rev.snapshot.settingsText).toContain("Sitzhöhe: 6");
    await logSet(r, fly.id, 0, 40, 12);
    await logSet(r, rev.id, 0, 20, 15);
    await r.sessions.complete(s.id);
    const s2 = await r.sessions.start(TEMPLATE_A_ID);
    expect((await r.sessions.lastPerformance("ex-butterfly", "dev-pec-fly", s2.id))!.sets[0].weightKg).toBe(40);
    expect((await r.sessions.lastPerformance("ex-reverse-butterfly", "dev-pec-fly", s2.id))!.sets[0].weightKg).toBe(20);
  });
});

describe("Beinpresse – Varianten", () => {
  it("beide Varianten sind auswählbar (vor dem Training)", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_B_ID, { slotChoices: { "slot-b-1": "ex-leg-press-plates" } });
    const first = (await r.sessions.exercises(s.id))[0];
    expect(first.exerciseId).toBe("ex-leg-press-plates");
    expect(first.deviceId).toBe("dev-leg-press-plates");
    expect(first.weightMode).toBe("plates_total");
    expect(first.alternativeExerciseIds).toEqual(["ex-leg-press-stack"]);
  });

  it("Wechsel einer leeren Position ersetzt Gerät und Eingabemodus", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_B_ID);
    const first = (await r.sessions.exercises(s.id))[0];
    expect(first.weightMode).toBe("block");
    const switched = await r.sessions.switchExercise(first.id, "ex-leg-press-plates", "replace");
    expect(switched.deviceId).toBe("dev-leg-press-plates");
    expect(switched.weightMode).toBe("plates_total");
    expect(switched.alternativeExerciseIds).toEqual(["ex-leg-press-stack"]);
    const sets = await r.db.sets.where("sessionExerciseId").equals(first.id).toArray();
    expect(sets.every((x) => x.deviceId === "dev-leg-press-plates" && x.weightBasis.mode === "plates_total")).toBe(true);
  });

  it("Variantenwechsel verändert keine bereits gespeicherten Sätze", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_B_ID);
    const first = (await r.sessions.exercises(s.id))[0];
    const logged = await logSet(r, first.id, 0, 100, 10);
    await expect(r.sessions.switchExercise(first.id, "ex-leg-press-plates", "replace")).rejects.toBeInstanceOf(
      SetsWouldBeLostError,
    );
    const added = await r.sessions.switchExercise(first.id, "ex-leg-press-plates", "add");
    expect(added.order).toBe(1);
    const original = await r.db.sets.get(logged.id);
    expect(original).toMatchObject({ exerciseId: "ex-leg-press-stack", deviceId: "dev-leg-press-stack", weightKg: 100 });
    expect((await r.db.sessionExercises.get(first.id))!.exerciseId).toBe("ex-leg-press-stack");
  });

  it("Gewichtsblock- und Scheibenwerte werden nicht vermischt", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_B_ID);
    const stack = (await r.sessions.exercises(s.id))[0];
    await logSet(r, stack.id, 0, 100, 10);
    const plates = await r.sessions.switchExercise(stack.id, "ex-leg-press-plates", "add");
    const pSet = (await r.db.sets.where("sessionExerciseId").equals(plates.id).sortBy("index"))[0];
    const load = { symmetric: true, left: [{ kg: 20, count: 2 }], right: [] };
    const total = totalPlateWeight(load);
    await r.sessions.updateSet(pSet.id, {
      weightKg: total,
      reps: 12,
      completed: true,
      weightBasis: { mode: "plates_calc", platesKg: total, ...load, includesStartWeight: false },
    });
    await r.sessions.complete(s.id);

    const stackSeries = await r.progress.seriesForExercise("ex-leg-press-stack");
    const plateSeries = await r.progress.seriesForExercise("ex-leg-press-plates");
    expect(stackSeries).toHaveLength(1);
    expect(plateSeries).toHaveLength(1);
    expect(stackSeries[0].points[0].topWeight).toBe(100);
    expect(plateSeries[0].points[0].topWeight).toBe(80);
    expect(plateSeries[0].key.basisKey).toBe("plates");

    const s2 = await r.sessions.start(TEMPLATE_B_ID);
    expect((await r.sessions.lastPerformance("ex-leg-press-stack", "dev-leg-press-stack", s2.id))!.sets[0].weightKg).toBe(100);
    expect((await r.sessions.lastPerformance("ex-leg-press-plates", "dev-leg-press-plates", s2.id))!.sets[0].weightKg).toBe(80);
  });

  it("Startgewicht ändert historische Sätze nicht und bildet eine eigene Vergleichsreihe", async () => {
    const r = await freshRepos();
    const s1 = await r.sessions.start(TEMPLATE_B_ID, { slotChoices: { "slot-b-1": "ex-leg-press-plates" } });
    const se1 = (await r.sessions.exercises(s1.id))[0];
    const set1 = (await r.db.sets.where("sessionExerciseId").equals(se1.id).sortBy("index"))[0];
    await r.sessions.updateSet(set1.id, {
      weightKg: 80,
      reps: 10,
      completed: true,
      weightBasis: { mode: "plates_total", platesKg: 80, includesStartWeight: false },
    });
    await r.sessions.complete(s1.id);

    const dev = (await r.devices.get("dev-leg-press-plates"))!;
    await r.devices.update(dev.id, { ...dev, startWeightKg: 40, includeStartWeight: true });
    const s2 = await r.sessions.start(TEMPLATE_B_ID, { slotChoices: { "slot-b-1": "ex-leg-press-plates" } });
    const se2 = (await r.sessions.exercises(s2.id))[0];
    const set2 = (await r.db.sets.where("sessionExerciseId").equals(se2.id).sortBy("index"))[0];
    expect(set2.weightBasis).toMatchObject({ includesStartWeight: true, startWeightKg: 40 });
    await r.sessions.updateSet(set2.id, {
      weightKg: 120,
      reps: 10,
      completed: true,
      weightBasis: { mode: "plates_total", platesKg: 80, includesStartWeight: true, startWeightKg: 40 },
    });
    await r.sessions.complete(s2.id);

    expect((await r.db.sets.get(set1.id))!.weightKg).toBe(80);
    const series = await r.progress.seriesForExercise("ex-leg-press-plates");
    expect(series.map((x) => x.key.basisKey).sort()).toEqual(["plates", "plates+start:40"]);
  });
});

describe("Volumen aus gespeicherten Sätzen", () => {
  it("Aufwärmsätze sind standardmässig ausgeschlossen", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    const se = await sessionExerciseFor(r, s.id, "ex-chest-press");
    await logSet(r, se.id, 0, 20, 15, { isWarmup: true });
    await logSet(r, se.id, 1, 50, 10);
    await logSet(r, se.id, 2, 50, 8);
    await r.sessions.complete(s.id);
    const sets = await r.sessions.sets(s.id);
    expect(computeVolume(sets)).toBe(900);
    const [series] = await r.progress.seriesForExercise("ex-chest-press");
    expect(series.points[0].volume).toBe(900);
    const [withWarmup] = await r.progress.seriesForExercise("ex-chest-press", { includeWarmup: true });
    expect(withWarmup.points[0].volume).toBe(1200);
  });
});

describe("Backup", () => {
  it("Export und erneuter Import stellen alle Daten inkl. Bilder wieder her", async () => {
    const r = await freshRepos();
    await r.devices.setUploadedImage("dev-row", new Uint8Array([1, 2, 3, 250]).buffer, "image/png");
    const s = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s.id, "ex-row")).id, 0, 45.5, 10);
    await r.sessions.complete(s.id);
    const json = await r.backup.exportBackupJson();

    const target = await freshRepos();
    const parsed = target.backup.parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    await target.backup.importBackup(parsed.backup);

    expect(await target.db.sessions.count()).toBe(1);
    const sets = await target.sessions.sets(s.id);
    expect(sets.find((x) => x.completed)!.weightKg).toBe(45.5);
    const device = (await target.devices.get("dev-row"))!;
    expect(device.image.kind).toBe("upload");
    const img = await target.devices.getImage((device.image as { blobId: string }).blobId);
    expect([...new Uint8Array(img!.data)]).toEqual([1, 2, 3, 250]);
  });

  it("Import mit ungültigem Schema wird abgelehnt", async () => {
    const r = await freshRepos();
    expect(r.backup.parseBackup("kein json").ok).toBe(false);
    expect(r.backup.parseBackup(JSON.stringify({ app: "x" })).ok).toBe(false);
    const backup = await r.backup.exportBackup();
    const broken = structuredClone(backup);
    broken.data.sets.push({ ...(broken.data.sets[0] ?? {}), id: "x", sessionExerciseId: "fehlt", reps: -3 } as never);
    expect(r.backup.parseBackup(JSON.stringify(broken)).ok).toBe(false);
  });

  it("CSV enthält eine Zeile pro Satz", async () => {
    const r = await freshRepos();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s.id, "ex-row")).id, 0, 45.5, 10);
    await r.sessions.complete(s.id);
    const csv = await r.backup.exportCsv();
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("Gewicht (kg)");
    expect(lines[1]).toContain("Rudern");
    expect(lines[1]).toContain("45.5");
  });
});

describe("Schultern (Migration bestehender Installationen)", () => {
  async function simulateOldInstall() {
    const r = await freshRepos();
    // Zustand vor der Erweiterung herstellen
    const slot = (await r.templates.slots(TEMPLATE_A_ID)).find((x) => x.exerciseId === "ex-shoulder-press")!;
    await r.templates.removeSlot(slot.id);
    await r.db.exercises.delete("ex-shoulder-press");
    await r.db.devices.delete("dev-shoulder-press");
    await r.db.templates.update(TEMPLATE_A_ID, {
      allowedMuscleGroups: ["brust", "ruecken", "bizeps", "trizeps", "bauch"],
      description: "Brust, Rücken, Bizeps, Trizeps, Bauch",
    });
    await r.db.meta.delete(MIGRATION_SHOULDERS);
    return r;
  }

  it("ergänzt Gerät, Übung, Muskelgruppe und Position hinter Reverse Butterfly genau einmal", async () => {
    const r = await simulateOldInstall();
    await r.devices.update("dev-chest-press", { name: "Meine Brustpresse", muscleGroup: "brust", loadingType: "selectorized" });
    await ensureSeeded(r.db);
    expect((await r.devices.get("dev-shoulder-press"))?.muscleGroup).toBe("schultern");
    expect((await r.templates.get(TEMPLATE_A_ID))!.allowedMuscleGroups).toContain("schultern");
    const ids = (await r.templates.slots(TEMPLATE_A_ID)).map((x) => x.exerciseId);
    expect(ids.indexOf("ex-shoulder-press")).toBe(ids.indexOf("ex-reverse-butterfly") + 1);
    expect((await r.templates.slots(TEMPLATE_A_ID)).map((x) => x.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    // Nutzeränderungen bleiben erhalten
    expect((await r.devices.get("dev-chest-press"))!.name).toBe("Meine Brustpresse");
    await ensureSeeded(r.db);
    expect((await r.templates.slots(TEMPLATE_A_ID)).filter((x) => x.exerciseId === "ex-shoulder-press")).toHaveLength(1);
  });

  it("vom Nutzer entfernte Schulterpresse wird nicht erneut eingefügt", async () => {
    const r = await freshRepos();
    const slot = (await r.templates.slots(TEMPLATE_A_ID)).find((x) => x.exerciseId === "ex-shoulder-press")!;
    await r.templates.removeSlot(slot.id);
    await ensureSeeded(r.db);
    expect((await r.templates.slots(TEMPLATE_A_ID)).some((x) => x.exerciseId === "ex-shoulder-press")).toBe(false);
  });

  it("Schulterpresse ist in Training B nicht zulässig", async () => {
    const r = await freshRepos();
    await expect(
      r.templates.addSlot(TEMPLATE_B_ID, { exerciseId: "ex-shoulder-press", targetSets: 3, targetRepsMin: 8, targetRepsMax: 10 }),
    ).rejects.toThrow();
  });
});

describe("Adduktoren / Abduktoren (Kombimaschine)", () => {
  it("beide Übungen nutzen dasselbe Gerät, führen aber getrennte Historien und Einstellungen", async () => {
    const r = await freshRepos();
    await r.exercises.saveSetting("ex-hip-adduction", "dev-hip-add-abd", { startPosition: "weit" });
    await r.exercises.saveSetting("ex-hip-abduction", "dev-hip-add-abd", { startPosition: "eng" });
    const s = await r.sessions.start(TEMPLATE_B_ID);
    const add = await sessionExerciseFor(r, s.id, "ex-hip-adduction");
    const abd = await sessionExerciseFor(r, s.id, "ex-hip-abduction");
    expect(add.deviceId).toBe("dev-hip-add-abd");
    expect(abd.deviceId).toBe("dev-hip-add-abd");
    expect(add.snapshot.settingsText).toContain("weit");
    expect(abd.snapshot.settingsText).toContain("eng");
    await logSet(r, add.id, 0, 50, 15);
    await logSet(r, abd.id, 0, 35, 15);
    await r.sessions.complete(s.id);
    expect((await r.progress.seriesForExercise("ex-hip-adduction"))[0].points[0].topWeight).toBe(50);
    expect((await r.progress.seriesForExercise("ex-hip-abduction"))[0].points[0].topWeight).toBe(35);
  });

  it("Migration ergänzt beide Positionen hinter dem Beinbeuger genau einmal", async () => {
    const r = await freshRepos();
    for (const slot of await r.templates.slots(TEMPLATE_B_ID)) {
      if (slot.exerciseId.startsWith("ex-hip-")) await r.templates.removeSlot(slot.id);
    }
    await r.db.exercises.bulkDelete(["ex-hip-adduction", "ex-hip-abduction"]);
    await r.db.devices.delete("dev-hip-add-abd");
    await r.db.meta.delete(MIGRATION_HIP);
    await ensureSeeded(r.db);
    await ensureSeeded(r.db);
    const ids = (await r.templates.slots(TEMPLATE_B_ID)).map((x) => x.exerciseId);
    expect(ids).toEqual([
      "ex-leg-press-stack",
      "ex-leg-curl",
      "ex-hip-adduction",
      "ex-hip-abduction",
      "ex-leg-extension",
      "ex-back-extension",
      "ex-calf-raise",
      "ex-crunch",
    ]);
    expect((await r.templates.slots(TEMPLATE_B_ID)).map((x) => x.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("Korrektur: Sätze zwischen Übungen tauschen", () => {
  async function legSession(r: Awaited<ReturnType<typeof freshRepos>>) {
    const s = await r.sessions.start(TEMPLATE_B_ID);
    const stack = (await r.sessions.exercises(s.id))[0];
    const plates = await r.sessions.switchExercise(stack.id, "ex-leg-press-plates", "add");
    // Verwechselt: Scheibenwerte beim Block, Blockwerte bei den Scheiben
    await logSet(r, stack.id, 0, 80, 12);
    await logSet(r, stack.id, 1, 80, 10);
    const pSet = (await r.db.sets.where("sessionExerciseId").equals(plates.id).sortBy("index"))[0];
    await r.sessions.updateSet(pSet.id, {
      weightKg: 120,
      reps: 10,
      completed: true,
      weightBasis: { mode: "plates_total", platesKg: 120, includesStartWeight: false },
    });
    return { s, stack, plates };
  }

  it("tauscht Werte vollständig und passt die Berechnungsgrundlage an das Gerät an", async () => {
    const r = await freshRepos();
    const { s, stack, plates } = await legSession(r);
    await r.sessions.complete(s.id);
    await r.sessions.swapSets(stack.id, plates.id);

    const stackSets = await r.db.sets.where("sessionExerciseId").equals(stack.id).sortBy("index");
    const plateSets = await r.db.sets.where("sessionExerciseId").equals(plates.id).sortBy("index");
    expect(stackSets.filter((x) => x.completed).map((x) => [x.weightKg, x.reps])).toEqual([[120, 10]]);
    expect(stackSets.every((x) => x.weightBasis.mode === "block" && x.deviceId === "dev-leg-press-stack")).toBe(true);
    expect(plateSets.filter((x) => x.completed).map((x) => [x.weightKg, x.reps])).toEqual([
      [80, 12],
      [80, 10],
    ]);
    expect(plateSets.every((x) => x.deviceId === "dev-leg-press-plates" && x.exerciseId === "ex-leg-press-plates")).toBe(true);
    expect(plateSets[0].weightBasis).toEqual({ mode: "plates_total", platesKg: 80, includesStartWeight: false });
    expect((await r.db.sessionExercises.get(plates.id))!.weightMode).toBe("plates_total");
    expect((await r.db.sessionExercises.get(stack.id))!.weightMode).toBe("block");
    expect((await r.sessions.get(s.id))!.editedAt).toBeTruthy();

    expect((await r.progress.seriesForExercise("ex-leg-press-stack"))[0].points[0].topWeight).toBe(120);
    expect((await r.progress.seriesForExercise("ex-leg-press-plates"))[0].points[0].topWeight).toBe(80);
    const s2 = await r.sessions.start(TEMPLATE_B_ID);
    expect((await r.sessions.lastPerformance("ex-leg-press-plates", "dev-leg-press-plates", s2.id))!.sets[0].weightKg).toBe(80);
  });

  it("lässt andere Einheiten unberührt und verbietet Tausch über Einheiten hinweg", async () => {
    const r = await freshRepos();
    const first = await legSession(r);
    await r.sessions.complete(first.s.id);
    const other = await legSession(r);
    await r.sessions.complete(other.s.id);
    const before = JSON.stringify(await r.sessions.sets(other.s.id));
    await r.sessions.swapSets(first.stack.id, first.plates.id);
    expect(JSON.stringify(await r.sessions.sets(other.s.id))).toBe(before);
    await expect(r.sessions.swapSets(first.stack.id, other.plates.id)).rejects.toThrow();
  });
});

describe("Adduktoren/Abduktoren unterscheidbar", () => {
  it("haben eigene Illustrationen und eindeutige Namen", async () => {
    const r = await freshRepos();
    const add = (await r.exercises.get("ex-hip-adduction"))!;
    const abd = (await r.exercises.get("ex-hip-abduction"))!;
    expect(add.illustrationKey).toBe("hip-adduction");
    expect(abd.illustrationKey).toBe("hip-abduction");
    expect(add.name).toContain("zusammen");
    expect(abd.name).toContain("auseinander");
  });

  it("Migration benennt nur unveränderte Namen um", async () => {
    const r = await freshRepos();
    await r.db.exercises.update("ex-hip-adduction", { name: "Adduktoren", illustrationKey: undefined });
    await r.db.exercises.update("ex-hip-abduction", { name: "Meine Abduktion", illustrationKey: undefined });
    await r.db.meta.delete(MIGRATION_HIP_LABELS);
    await ensureSeeded(r.db);
    await ensureSeeded(r.db);
    expect((await r.exercises.get("ex-hip-adduction"))!.name).toBe("Adduktoren – Beine zusammen");
    expect((await r.exercises.get("ex-hip-abduction"))!.name).toBe("Meine Abduktion");
    expect((await r.exercises.get("ex-hip-abduction"))!.illustrationKey).toBe("hip-abduction");
  });
});

describe("Latzug: Pulldown-Maschine oder klassisch am Kabelzug", () => {
  it("Position in Training A bietet beide Varianten mit getrennten Geräten", async () => {
    const r = await freshRepos();
    const slot = (await r.templates.slots(TEMPLATE_A_ID)).find((x) => x.exerciseId === "ex-lat-pulldown")!;
    expect(slot.alternativeExerciseIds).toEqual(["ex-lat-cable"]);
    expect((await r.exercises.get("ex-lat-cable"))!.deviceId).toBe("dev-lat-cable");
    const s = await r.sessions.start(TEMPLATE_A_ID, { slotChoices: { [slot.id]: "ex-lat-cable" } });
    const se = await sessionExerciseFor(r, s.id, "ex-lat-cable");
    expect(se.deviceId).toBe("dev-lat-cable");
    expect(se.alternativeExerciseIds).toEqual(["ex-lat-pulldown"]);
  });

  it("führt getrennte Historien und wechselt während des Trainings", async () => {
    const r = await freshRepos();
    const s1 = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s1.id, "ex-lat-pulldown")).id, 0, 60, 10);
    await r.sessions.complete(s1.id);
    const s2 = await r.sessions.start(TEMPLATE_A_ID);
    const pull = await sessionExerciseFor(r, s2.id, "ex-lat-pulldown");
    const cable = await r.sessions.switchExercise(pull.id, "ex-lat-cable", "replace");
    await logSet(r, cable.id, 0, 45, 12);
    await r.sessions.complete(s2.id);
    expect((await r.progress.seriesForExercise("ex-lat-pulldown"))[0].points.map((p) => p.topWeight)).toEqual([60]);
    expect((await r.progress.seriesForExercise("ex-lat-cable"))[0].points.map((p) => p.topWeight)).toEqual([45]);
    const s3 = await r.sessions.start(TEMPLATE_A_ID);
    expect((await r.sessions.lastPerformance("ex-lat-pulldown", "dev-lat-pulldown", s3.id))!.sets[0].weightKg).toBe(60);
  });

  async function oldInstall() {
    const r = await freshRepos();
    await r.db.exercises.delete("ex-lat-cable");
    await r.db.devices.delete("dev-lat-cable");
    await r.db.devices.update("dev-lat-pulldown", { name: "Cybex Latzug", description: "Latzug mit Gewichtsblock." });
    await r.db.exercises.update("ex-lat-pulldown", { name: "Latzug" });
    await r.db.templateSlots.update("slot-a-3", { alternativeExerciseIds: [], label: undefined });
    await r.db.meta.delete(MIGRATION_LAT_VARIANTS);
    return r;
  }

  it("Migration: bisherige Historie bleibt bei der Pulldown-Maschine, Alternative wird einmal ergänzt", async () => {
    const r = await oldInstall();
    const s = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s.id, "ex-lat-pulldown")).id, 0, 55, 10);
    await r.sessions.complete(s.id);
    await ensureSeeded(r.db);
    await ensureSeeded(r.db);
    expect((await r.devices.get("dev-lat-pulldown"))!.name).toBe("Cybex Latzug – Pulldown-Maschine");
    expect((await r.exercises.get("ex-lat-pulldown"))!.name).toBe("Latzug – Pulldown-Maschine");
    expect(await r.devices.get("dev-lat-cable")).toBeTruthy();
    const slot = (await r.db.templateSlots.get("slot-a-3"))!;
    expect(slot.alternativeExerciseIds).toEqual(["ex-lat-cable"]);
    expect(slot.label).toBe("Latzug");
    expect((await r.progress.seriesForExercise("ex-lat-pulldown"))[0].points[0].topWeight).toBe(55);
    expect((await r.sessions.exercises(s.id)).find((x) => x.exerciseId === "ex-lat-pulldown")!.snapshot.exerciseName).toBe("Latzug");
  });

  it("Migration: eigene Namen bleiben, entfernter Latzug wird nicht neu angelegt", async () => {
    const r = await oldInstall();
    await r.db.exercises.update("ex-lat-pulldown", { name: "Mein Latzug" });
    await r.templates.removeSlot("slot-a-3");
    await ensureSeeded(r.db);
    expect((await r.exercises.get("ex-lat-pulldown"))!.name).toBe("Mein Latzug");
    expect((await r.templates.slots(TEMPLATE_A_ID)).some((x) => x.exerciseId.startsWith("ex-lat-"))).toBe(false);
  });
});

describe("4-Tage-Plan: Umbau bestehender Installationen", () => {
  async function v1Install() {
    const r = await freshRepos();
    const { SEED_TEMPLATE_A_SLOTS } = await import("@/data/seed/seedData");
    await r.db.templateSlots.where("templateId").equals(TEMPLATE_A_ID).delete();
    const now = new Date().toISOString();
    await r.db.templateSlots.bulkAdd(
      SEED_TEMPLATE_A_SLOTS.map((x, i) => ({
        id: x.id,
        templateId: TEMPLATE_A_ID,
        order: i,
        label: x.label,
        exerciseId: x.exerciseId,
        alternativeExerciseIds: x.alternativeExerciseIds ?? [],
        targetSets: 3,
        targetRepsMin: 10,
        targetRepsMax: 12,
        restSeconds: 90,
        active: true,
        createdAt: now,
        updatedAt: now,
      })),
    );
    await r.db.templates.update(TEMPLATE_A_ID, { allowedMuscleGroups: ["brust", "ruecken", "schultern", "bizeps", "trizeps", "bauch"] });
    await r.db.meta.delete(MIGRATION_PLAN_V2);
    return r;
  }

  it("behält Historie, eigene Übungen und bewusst gewählte Varianten", async () => {
    const r = await v1Install();
    await setNormalPhase(r);
    const s = await r.sessions.start(TEMPLATE_A_ID);
    await logSet(r, (await sessionExerciseFor(r, s.id, "ex-chest-press")).id, 0, 70, 8);
    await r.sessions.complete(s.id);
    const custom = await r.exercises.create({ name: "Schrägbank", muscleGroup: "brust", deviceId: "dev-chest-press" });
    await r.templates.addSlot(TEMPLATE_A_ID, { exerciseId: custom.id, targetSets: 2, targetRepsMin: 8, targetRepsMax: 10 });
    await r.templates.updateSlot("slot-a-3", { exerciseId: "ex-lat-cable", alternativeExerciseIds: ["ex-lat-pulldown"] });

    await ensureSeeded(r.db);
    await ensureSeeded(r.db);

    const slots = await r.templates.slots(TEMPLATE_A_ID);
    expect(slots.map((x) => x.exerciseId)).toEqual([
      "ex-chest-press",
      "ex-lat-cable",
      "ex-row",
      "ex-shoulder-press",
      "ex-butterfly",
      "ex-lateral-raise",
      "ex-reverse-butterfly",
      "ex-biceps-curl",
      "ex-triceps-pushdown",
      "ex-neck-shrug",
      custom.id,
    ]);
    expect(slots[1].alternativeExerciseIds).toEqual(["ex-lat-pulldown"]);
    expect(slots[8].alternativeExerciseIds).toEqual(["ex-triceps-extension"]);
    expect(slots.some((x) => x.exerciseId === "ex-crunch")).toBe(false);
    expect((await r.templates.get(TEMPLATE_A_ID))!.allowedMuscleGroups).toContain("nacken");
    expect((await r.progress.seriesForExercise("ex-chest-press"))[0].points[0].topWeight).toBe(70);
  });
});

describe("Ernährungsprofil", () => {
  const input = {
    sex: "m" as const,
    birthYear: 1996,
    heightCm: 180,
    weightKg: 100,
    goalWeightKg: 85,
    activityFactor: 1.45,
    deficitPct: 20,
    proteinPerKgGoal: 2,
    fatMinG: 70,
    fatMaxG: 90,
    meals: [
      { id: "mittag" as const, name: "Mittag", time: "12:00", kcalSharePct: 55, proteinSharePct: 48 },
      { id: "abend" as const, name: "Abend", time: "19:00", kcalSharePct: 45, proteinSharePct: 52 },
    ],
  };

  it("speichert ein gültiges Profil und lehnt Unsinn ab", async () => {
    const r = await freshRepos();
    await r.profile.save(input);
    expect((await r.profile.get())!.weightKg).toBe(100);
    await expect(r.profile.save({ ...input, heightCm: 20 })).rejects.toThrow();
    await expect(r.profile.save({ ...input, fatMinG: 100, fatMaxG: 50 })).rejects.toThrow(/Fett/);
    await expect(
      r.profile.save({ ...input, meals: [{ ...input.meals[0], kcalSharePct: 70 }, input.meals[1]] }),
    ).rejects.toThrow(/100 %/);
  });

  it("ist im Backup enthalten; alte Backups ohne Profil bleiben gültig", async () => {
    const r = await freshRepos();
    await r.profile.save(input);
    const json = await r.backup.exportBackupJson();
    const target = await freshRepos();
    const parsed = target.backup.parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) await target.backup.importBackup(parsed.backup);
    expect((await target.profile.get())!.goalWeightKg).toBe(85);

    const old = JSON.parse(json);
    delete old.data.profile;
    expect(target.backup.parseBackup(JSON.stringify(old)).ok).toBe(true);
  });
});

describe("Ernährung: Zutaten, Lieblingsliste, Ausschlüsse, Tagesplan", () => {
  const profileInput = {
    sex: "m" as const,
    birthYear: 1996,
    heightCm: 180,
    weightKg: 100,
    goalWeightKg: 85,
    activityFactor: 1.45,
    deficitPct: 20,
    proteinPerKgGoal: 2,
    fatMinG: 70,
    fatMaxG: 90,
    meals: [
      { id: "mittag" as const, name: "Mittag", time: "12:00", kcalSharePct: 55, proteinSharePct: 48 },
      { id: "abend" as const, name: "Abend", time: "19:00", kcalSharePct: 45, proteinSharePct: 52 },
    ],
  };

  it("Seed: Zutaten, Standard-Ausschlüsse, Start-Lieblingsliste und Abendvorlage", async () => {
    const r = await freshRepos();
    expect((await r.food.ingredients()).length).toBeGreaterThan(35);
    expect(await r.food.exclusionTerms()).toEqual(expect.arrayContaining(["Lachs", "Nüsse", "Skyr"]));
    expect(await r.food.favoriteIngredientIds()).toEqual(expect.arrayContaining(["ing-poulet", "ing-reis"]));
    expect((await r.food.template())!.items).toHaveLength(7);
  });

  it("eigene Zutat: Etikettwerte geprüft, ausgeschlossene Namen abgelehnt", async () => {
    const r = await freshRepos();
    const ing = await r.food.addIngredient({
      name: "Rindsentrecote",
      category: "protein",
      per100: { kcal: 150, protein: 22, carbs: 0, fat: 7 },
      department: "Fleisch & Fisch",
    });
    expect(ing.source).toBe("own");
    await expect(
      r.food.addIngredient({ name: "Lachsfilet", category: "protein", per100: { kcal: 200, protein: 20, carbs: 0, fat: 13 }, department: "Fleisch & Fisch" }),
    ).rejects.toThrow(/Ausschlussliste/);
    await expect(
      r.food.addIngredient({ name: "Unsinn", category: "protein", per100: { kcal: 10, protein: 50, carbs: 0, fat: 40 }, department: "Fleisch & Fisch" }),
    ).rejects.toThrow(/kcal passen nicht/);
  });

  it("neuer Ausschluss entfernt passende Lieblingszutaten", async () => {
    const r = await freshRepos();
    await r.food.addExclusion("Reis");
    expect(await r.food.favoriteIngredientIds()).not.toContain("ing-reis");
    await expect(r.food.addFavoriteIngredient("ing-reis")).rejects.toThrow(/Ausschlussliste/);
  });

  it("Tagesplan: erzeugen, sperren, tauschen, Portion", async () => {
    const { planMeal } = await import("@/data/nutritionService");
    const r = await freshRepos();
    await expect(planMeal(r, "2026-12-01", "mittag", "regel", 1)).rejects.toThrow(/Ernährungsprofil/);
    await r.profile.save(profileInput);
    const first = await planMeal(r, "2026-12-01", "mittag", "regel", 1);
    expect(first.result.withinTolerance).toBe(true);
    expect((await r.food.planEntry("2026-12-01", "mittag"))!.dishId).toBe(first.dish.id);

    await r.food.setLocked("2026-12-01", "mittag", true);
    await expect(planMeal(r, "2026-12-01", "mittag", "regel", 2)).rejects.toThrow(/gesperrt/);
    await r.food.setLocked("2026-12-01", "mittag", false);

    const swapped = await planMeal(r, "2026-12-01", "mittag", "regel", 2);
    expect(swapped.result.combo).not.toBe(first.result.combo);

    await r.food.setPortion("2026-12-01", "mittag", 1.5);
    expect((await r.food.planEntry("2026-12-01", "mittag"))!.portionFactor).toBe(1.2);

    const evening = await planMeal(r, "2026-12-01", "abend", "vorlage");
    expect(evening.dish.source).toBe("vorlage");
  });

  it("Backup enthält Ernährungsdaten", async () => {
    const r = await freshRepos();
    await r.food.addExclusion("Thunfisch");
    const json = await r.backup.exportBackupJson();
    const target = await freshRepos();
    const parsed = target.backup.parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) await target.backup.importBackup(parsed.backup);
    expect(await target.food.exclusionTerms()).toContain("Thunfisch");
    expect((await target.food.ingredients()).length).toBeGreaterThan(35);
  });
});

describe("Meal-Prep-Wochenplan", () => {
  const profileInput = {
    sex: "m" as const,
    birthYear: 1996,
    heightCm: 180,
    weightKg: 100,
    goalWeightKg: 85,
    activityFactor: 1.45,
    deficitPct: 20,
    proteinPerKgGoal: 2,
    fatMinG: 70,
    fatMaxG: 90,
    meals: [
      { id: "mittag" as const, name: "Mittag", time: "12:00", kcalSharePct: 55, proteinSharePct: 48 },
      { id: "abend" as const, name: "Abend", time: "19:00", kcalSharePct: 45, proteinSharePct: 52 },
    ],
  };
  const WEEK = "2026-11-29";

  it("plant Mo–Fr, keine Mahlzeiten an Freestyle-Tagen, gleiches Gericht pro Kochsession", async () => {
    const { planWeek, loadWeek } = await import("@/data/mealPrepService");
    const r = await freshRepos();
    await r.profile.save(profileInput);
    await planWeek(r, WEEK, 11);
    const w = await loadWeek(r, WEEK);
    expect(new Set(w.meals.map((m) => m.date))).toEqual(new Set(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]));
    expect(w.meals.some((m) => w.freestyle.includes(m.date))).toBe(false);
    const mo = w.meals.find((m) => m.date === "2026-11-30" && m.slot === "mittag")!;
    const di = w.meals.find((m) => m.date === "2026-12-01" && m.slot === "mittag")!;
    expect(mo.dish.id).toBe(di.dish.id);
    // vorgekocht für 2 Tage: muss mindestens 2 Tage halten und meal-prep-tauglich sein
    expect(mo.dish.shelfLifeDays).toBeGreaterThanOrEqual(2);
    expect(mo.dish.mealPrepOk).toBe(true);
    // Abend standardmässig aus der Vorlage
    expect(w.meals.find((m) => m.slot === "abend")!.dish.source).toBe("vorlage");
  });

  it("gesperrte Gerichte bleiben beim Neuplanen erhalten", async () => {
    const { planWeek, loadWeek } = await import("@/data/mealPrepService");
    const r = await freshRepos();
    await r.profile.save(profileInput);
    await planWeek(r, WEEK, 3);
    const before = (await r.food.planEntry("2026-12-04", "mittag"))!;
    await r.food.setLocked("2026-12-04", "mittag", true);
    await planWeek(r, WEEK, 99);
    expect((await r.food.planEntry("2026-12-04", "mittag"))!.dishId).toBe(before.dishId);
    expect((await loadWeek(r, WEEK)).locked.has("2026-12-04|mittag")).toBe(true);
  });

  it("Rhythmus-Validierung und Freestyle-Log", async () => {
    const { saveFreestyle } = await import("@/data/mealPrepService");
    const r = await freshRepos();
    await expect(
      r.settings.update({ prepSessions: [{ cookWeekday: 0, coversWeekdays: [1] }, { cookWeekday: 2, coversWeekdays: [1] }] }),
    ).rejects.toThrow(/nur von einer/);
    await saveFreestyle(r, "2026-12-05", { level: "schwer" });
    expect((await r.db.freestyleLogs.get("2026-12-05"))!.level).toBe("schwer");
    await expect(saveFreestyle(r, "2026-12-06", { level: "frei" })).rejects.toThrow(/kcal/);
  });
});

describe("Körper: Gewicht, Umfänge, Anpassung", () => {
  const profileInput = {
    sex: "m" as const,
    birthYear: 1996,
    heightCm: 180,
    weightKg: 100,
    goalWeightKg: 85,
    activityFactor: 1.45,
    deficitPct: 20,
    proteinPerKgGoal: 2,
    fatMinG: 70,
    fatMaxG: 90,
    meals: [
      { id: "mittag" as const, name: "Mittag", time: "12:00", kcalSharePct: 55, proteinSharePct: 48 },
      { id: "abend" as const, name: "Abend", time: "19:00", kcalSharePct: 45, proteinSharePct: 52 },
    ],
  };

  it("validiert Gewicht und Umfänge", async () => {
    const r = await freshRepos();
    await r.body.logWeight("2026-11-01", 100.24);
    expect((await r.body.weights())[0].kg).toBe(100.2);
    await expect(r.body.logWeight("2026-11-02", 5)).rejects.toThrow();
    await expect(r.body.logMeasurement("2026-11-02", {})).rejects.toThrow(/Mindestens/);
    await expect(r.body.logMeasurement("2026-11-02", { waistCm: 500 })).rejects.toThrow();
    await r.body.logMeasurement("2026-11-02", { waistCm: 120.5 });
  });

  it("bestätigte Anpassung senkt das Kalorienziel, Ablehnung nicht; danach 2 Wochen Pause", async () => {
    const { computeTargets } = await import("@/domain/energy");
    const r = await freshRepos();
    await r.profile.save(profileInput);
    for (let i = 0; i < 15; i++) {
      const d = `2026-11-${String(i + 1).padStart(2, "0")}`;
      await r.body.logWeight(d, 100 - i * 0.05);
    }
    const before = computeTargets((await r.profile.get())!).day.kcal;
    const s = (await r.body.currentSuggestion("2026-11-15"))!;
    expect(s.kind).toBe("reduce");
    expect(s.ingredientName).toBe("Reis");
    await r.body.decide(s, true, "2026-11-15");
    const after = computeTargets((await r.profile.get())!).day.kcal;
    expect(after).toBeLessThan(before);
    expect(Math.abs(after - before - s.deltaKcal)).toBeLessThanOrEqual(10);
    expect(await r.body.currentSuggestion("2026-11-20")).toBeNull();
    expect((await r.body.adjustments())[0].status).toBe("accepted");
  });

  it("Körperdaten und Fotos im Backup", async () => {
    const r = await freshRepos();
    await r.body.logWeight("2026-11-01", 99);
    await r.body.addPhoto("2026-11-01", new Uint8Array([1, 2, 3]).buffer, "image/jpeg");
    const json = await r.backup.exportBackupJson();
    const t = await freshRepos();
    const parsed = t.backup.parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) await t.backup.importBackup(parsed.backup);
    expect((await t.body.weights())[0].kg).toBe(99);
    expect([...new Uint8Array((await t.body.photos())[0].data)]).toEqual([1, 2, 3]);
  });
});

describe("Cardio: Speichern, Duplikate, Import, Backup", () => {
  const base = { startedAt: "2026-11-24T06:00:00.000Z", source: "manuell" as const, type: "laufband" as const, durationMin: 40 };

  it("Duplikat wird zusammengeführt statt doppelt gespeichert", async () => {
    const r = await freshRepos();
    const a = await r.cardio.save({ ...base, kcal: 350 });
    expect(a.merged).toBe(false);
    const b = await r.cardio.save({ ...base, source: "datei", startedAt: "2026-11-24T06:01:00.000Z", durationMin: 41, avgHr: 122, rawRef: "x.fit" });
    expect(b).toEqual({ id: a.id, merged: true });
    const all = await r.cardio.list();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kcal: 350, avgHr: 122, rawRef: "x.fit" });
  });

  it("Distanz nachtragen (Laufband ohne Distanz von Garmin)", async () => {
    const r = await freshRepos();
    const { id } = await r.cardio.save({ ...base, source: "garmin", rawRef: "garmin:1" });
    const s = (await r.cardio.list())[0];
    const { id: _i, createdAt: _c, updatedAt: _u, ...input } = s;
    void _i; void _c; void _u;
    await r.cardio.update(id, { ...input, distanceKm: 4.2 });
    expect((await r.cardio.list())[0]).toMatchObject({ distanceKm: 4.2, source: "garmin" });
    // Erneuter Garmin-Abruf (ohne Distanz) überschreibt die nachgetragene Distanz nicht
    await r.cardio.save({ ...base, source: "garmin", rawRef: "garmin:1" });
    expect((await r.cardio.list())[0].distanceKm).toBe(4.2);
    await expect(r.cardio.update(id, { ...input, distanceKm: 150 })).rejects.toThrow(/Distanz/);
  });

  it("Garmin-Abruf ohne Vorschau: neu, Duplikat ergänzt, Tageswerte, letzter Abruf gemerkt", async () => {
    const r = await freshRepos();
    await r.cardio.save({ ...base, source: "garmin", distanceKm: 4.2 });
    const res = await r.cardio.importGarmin(
      {
        activities: [
          { ...base, source: "garmin", avgHr: 120 },
          { ...base, source: "garmin", startedAt: "2026-11-25T06:00:00.000Z" },
        ],
        skipped: 0,
        days: [{ date: "2026-11-24", steps: 9000 }],
      },
      "2026-11-28",
    );
    expect(res).toEqual({ added: 1, merged: 1 });
    const list = await r.cardio.list();
    expect(list.find((s) => s.startedAt === base.startedAt)).toMatchObject({ distanceKm: 4.2, avgHr: 120 });
    expect(list.filter((s) => s.distanceKm === undefined)).toHaveLength(1); // erscheint unter „Distanz nachtragen“
    expect(await r.cardio.lastGarminFetch()).toBe("2026-11-28");
    expect((await r.cardio.metrics())[0].steps).toBe(9000);
  });

  it("unplausible Werte werden abgelehnt", async () => {
    const r = await freshRepos();
    await expect(r.cardio.save({ ...base, durationMin: 400 })).rejects.toThrow(/Dauer/);
    await expect(r.cardio.save({ ...base, avgHr: 250 })).rejects.toThrow(/Durchschnittspuls/);
  });

  it("Import-Vorschau markiert Duplikate und Fehler, speichert erst bei Übernahme", async () => {
    const r = await freshRepos();
    await r.cardio.save(base);
    const rows = await r.cardio.previewImport([
      { ...base, source: "datei" },
      { ...base, source: "datei", startedAt: "2026-11-25T06:00:00.000Z" },
      { ...base, source: "datei", durationMin: 0 },
    ]);
    expect(rows[0].duplicateOf).toBeTruthy();
    expect(rows[1].duplicateOf).toBeUndefined();
    expect(rows[2].error).toBeTruthy();
    expect(await r.db.cardioSessions.count()).toBe(1);
    expect(await r.cardio.importRows(rows)).toEqual({ added: 1, merged: 1 });
    expect(await r.db.cardioSessions.count()).toBe(2);
  });

  it("Tageswerte, Zone 2 aus Profil, Backup-Rundreise", async () => {
    const r = await freshRepos();
    await r.cardio.logMetric("2026-11-24", { steps: 9000, restingHr: 61 });
    await expect(r.cardio.logMetric("2026-11-24", { restingHr: 10 })).rejects.toThrow(/Ruhepuls/);
    expect(await r.cardio.zone2()).toBeNull();
    await r.settings.update({ zone2LowPct: 65, zone2HighPct: 75 });
    await expect(r.settings.update({ zone2LowPct: 80, zone2HighPct: 70 })).rejects.toThrow(/Zone-2/);
    await r.cardio.save(base);
    const json = await r.backup.exportBackupJson();
    const parsed = r.backup.parseBackup(json);
    expect(parsed.ok).toBe(true);
    const r2 = await freshRepos();
    if (parsed.ok) await r2.backup.importBackup(parsed.backup);
    expect(await r2.cardio.list()).toHaveLength(1);
    expect((await r2.cardio.metrics())[0]).toMatchObject({ steps: 9000, restingHr: 61 });
    expect((await r2.settings.get()).zone2LowPct).toBe(65);
  });
});
