import { describe, expect, it } from "vitest";
import {
  plannedFor,
  plannedTrainingsPerWeek,
  programPhase,
  programWeek,
  setsForPhase,
  suggestProgression,
  trainingStreak,
  weeklyVolumeByMuscle,
} from "@/domain/program";
import type { SessionExercise, SetEntry } from "@/domain/types";

const set = (weightKg: number, reps: number, extra: Partial<SetEntry> = {}) =>
  ({ completed: true, isWarmup: false, weightKg, reps, ...extra }) as SetEntry;

describe("Doppelte Progression", () => {
  it("schlägt die nächste Gewichtsstufe vor, wenn alle Sätze die obere Wdh.-Zahl erreichen", () => {
    expect(suggestProgression([set(40, 12), set(40, 12), set(40, 13)], 12, 5)).toEqual(
      expect.objectContaining({ kind: "increase", fromKg: 40, toKg: 45 }),
    );
  });
  it("hält das Gewicht, solange nicht alle Sätze die obere Wdh.-Zahl erreichen", () => {
    expect(suggestProgression([set(40, 12), set(40, 10)], 12, 5)).toEqual(
      expect.objectContaining({ kind: "hold", weightKg: 40 }),
    );
  });
  it("ignoriert Aufwärm- und offene Sätze", () => {
    expect(
      suggestProgression([set(20, 5, { isWarmup: true }), set(40, 12), set(50, 2, { completed: false })], 12, 2.5),
    ).toEqual(expect.objectContaining({ kind: "increase", toKg: 42.5 }));
  });
  it("ohne Werte kein Vorschlag", () => {
    expect(suggestProgression([], 12)).toEqual({ kind: "none" });
  });
});

describe("Programmphase", () => {
  const today = new Date(2026, 10, 25); // Mittwoch, 25.11.2026
  it("Woche 1 und 2 sind Einstiegswochen", () => {
    expect(programWeek("2026-11-23", today)).toBe(1);
    expect(programPhase("2026-11-23", 7, today)?.phase).toBe("einstieg");
    expect(programPhase("2026-11-16", 7, today)?.phase).toBe("einstieg");
    expect(programPhase("2026-11-09", 7, today)?.phase).toBe("normal");
  });
  it("nach 7 Trainingswochen folgt eine Deload-Woche, danach neuer Zyklus ohne Einstieg", () => {
    // Start vor 7 Wochen → aktuelle Woche ist Woche 8 = Deload
    expect(programPhase("2026-10-05", 7, today)).toEqual({ week: 8, phase: "deload", weeksUntilDeload: 0 });
    expect(programPhase("2026-09-28", 7, today)?.phase).toBe("normal"); // Woche 9
    expect(programPhase("2026-10-12", 6, today)?.phase).toBe("deload"); // 6 Wochen + Deload
  });
  it("Einstieg und Deload: ein Satz weniger, mindestens 1", () => {
    expect(setsForPhase(3, "einstieg")).toBe(2);
    expect(setsForPhase(1, "deload")).toBe(1);
    expect(setsForPhase(4, "normal")).toBe(4);
  });
  it("ohne Programmstart keine Phase", () => {
    expect(programPhase(undefined)).toBeNull();
  });
});

describe("Wochenplan", () => {
  it("Standard: Mo A, Di B, Mi Cardio, Do A, Fr B", () => {
    expect(plannedFor(undefined, new Date(2026, 10, 23))).toBe("A"); // Montag
    expect(plannedFor(undefined, new Date(2026, 10, 25))).toBe("cardio");
    expect(plannedFor(undefined, new Date(2026, 10, 28))).toBe("frei");
    expect(plannedTrainingsPerWeek(undefined)).toBe(4);
  });
});

describe("Wochenauswertung", () => {
  it("Arbeitssätze und Volumen pro Muskelgruppe", () => {
    const sessions = [
      { id: "s1", status: "completed" as const, startedAt: "2026-11-23T10:00:00" },
      { id: "s2", status: "aborted" as const, startedAt: "2026-11-24T10:00:00" },
    ];
    const ses = [
      { id: "e1", sessionId: "s1", snapshot: { muscleGroup: "brust" } },
      { id: "e2", sessionId: "s2", snapshot: { muscleGroup: "beine" } },
    ] as SessionExercise[];
    const sets = [
      { ...set(50, 10), sessionExerciseId: "e1" },
      { ...set(20, 10, { isWarmup: true }), sessionExerciseId: "e1" },
      { ...set(100, 10), sessionExerciseId: "e2" },
    ] as SetEntry[];
    expect(weeklyVolumeByMuscle(sessions, ses, sets, new Date(2026, 10, 23), new Date(2026, 10, 30))).toEqual([
      { muscleGroup: "brust", workingSets: 1, volume: 500 },
    ]);
  });

  it("Streak zählt Wochen mit allen geplanten Trainings", () => {
    const today = new Date(2026, 10, 25);
    const week = (mon: number[]) => mon.map((d) => new Date(2026, 10, d, 10).toISOString());
    const done = [...week([9, 10, 12, 13]), ...week([16, 17, 19, 20])];
    expect(trainingStreak(done, 4, today)).toBe(2); // laufende Woche noch nicht erfüllt
    expect(trainingStreak([...done, ...week([23, 24, 24, 25])], 4, today)).toBe(3);
    expect(trainingStreak(week([16, 17]), 4, today)).toBe(0);
  });
});
