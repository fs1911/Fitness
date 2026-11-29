import { describe, expect, it } from "vitest";
import {
  cardioWeek,
  isDuplicate,
  isZone2,
  mergeCardio,
  cardioSummary,
  weeklyTotals,
  parseDurationInput,
  zone2Bounds,
  type CardioInput,
} from "@/domain/cardio";
import { garminRange, mapGarminResponse, mapGarminType } from "@/domain/garmin";


describe("Duplikate", () => {
  const base: CardioInput = { startedAt: "2026-11-20T07:00:00.000Z", source: "manuell", type: "laufband", durationMin: 40 };
  it("Start ±2 Min. und ähnliche Dauer", () => {
    expect(isDuplicate(base, { ...base, startedAt: "2026-11-20T07:01:30.000Z", durationMin: 42 })).toBe(true);
    expect(isDuplicate(base, { ...base, startedAt: "2026-11-20T07:03:00.000Z" })).toBe(false);
    expect(isDuplicate(base, { ...base, durationMin: 60 })).toBe(false);
  });
  it("Zusammenführen ergänzt fehlende Werte, überschreibt keine", () => {
    const m = mergeCardio({ ...base, kcal: 300 }, { ...base, source: "datei", kcal: 999, avgHr: 125, rawRef: "a.fit" });
    expect(m.kcal).toBe(300);
    expect(m.avgHr).toBe(125);
    expect(m.rawRef).toBe("a.fit");
  });
});

describe("Zone 2 und Woche", () => {
  it("60–70 % von 220 − Alter, anpassbar", () => {
    expect(zone2Bounds(34)).toEqual({ maxHr: 186, low: 112, high: 130 });
    expect(zone2Bounds(34, 65, 75)).toEqual({ maxHr: 186, low: 121, high: 140 });
    expect(isZone2(120, { low: 112, high: 130 })).toBe(true);
    expect(isZone2(140, { low: 112, high: 130 })).toBe(false);
    expect(isZone2(undefined, { low: 112, high: 130 })).toBeNull();
  });
  it("Wochenübersicht", () => {
    const weekStart = new Date(2026, 10, 23); // Montag
    const w = cardioWeek(
      [
        { startedAt: new Date(2026, 10, 24, 7).toISOString(), durationMin: 40, avgHr: 120, kcal: 350 },
        { startedAt: new Date(2026, 10, 25, 7).toISOString(), durationMin: 20, avgHr: 120 }, // zu kurz
        { startedAt: new Date(2026, 10, 26, 7).toISOString(), durationMin: 45, avgHr: 150, kcal: 500 }, // zu hoch
        { startedAt: new Date(2026, 10, 20, 7).toISOString(), durationMin: 45, avgHr: 120 }, // Vorwoche
      ],
      [
        { id: "2026-11-23", steps: 8000, restingHr: 62 },
        { id: "2026-11-24", steps: 10000, restingHr: 60 },
        { id: "2026-11-18", restingHr: 66 },
      ],
      weekStart,
      { low: 112, high: 130 },
    );
    expect(w).toMatchObject({ zone2Sessions: 1, sessions: 3, totalMinutes: 105, avgSteps: 9000, stepDays: 2, restingHrAvg: 61, restingHrPrevAvg: 66, kcal: 850 });
  });
});

describe("Garmin Personal API", () => {
  it("Aktivitäten, Schritte und Ruhepuls werden übernommen; Krafttraining und Unplausibles nicht", () => {
    const r = mapGarminResponse({
      activities: [
        { activityId: 1, startTimeGMT: "2026-11-24 06:00:00", duration: 2400.5, distance: 0, calories: 410, averageHR: 121.4, maxHR: 140, activityType: { typeKey: "treadmill_running" } },
        { activityId: 2, startTimeGMT: "2026-11-25 17:00:00", duration: 3600, distance: 21500, calories: 600, averageHR: 128, activityType: { typeKey: "road_biking" } },
        { activityId: 3, startTimeGMT: "2026-11-25 18:30:00", duration: 3000, activityType: { typeKey: "strength_training" } },
        { activityId: 4, startTimeGMT: "2026-11-26 06:00:00", duration: 2400, averageHR: 300, activityType: { typeKey: "walking" } },
        { foo: "bar" },
      ],
      steps: [{ calendarDate: "2026-11-24", totalSteps: 9123 }, { calendarDate: "2026-11-25", totalSteps: null }],
      resting: [{ calendarDate: "2026-11-24", restingHeartRate: 61 }, { calendarDate: "2026-11-25", restingHeartRate: 5 }],
    });
    expect(r.activities).toHaveLength(2);
    expect(r.activities[0]).toMatchObject({
      startedAt: "2026-11-24T06:00:00.000Z",
      source: "garmin",
      type: "laufband",
      durationMin: 40,
      kcal: 410,
      avgHr: 121,
      maxHr: 140,
      rawRef: "garmin:1",
    });
    expect(r.activities[0].distanceKm).toBeUndefined(); // Laufband: Distanz wird nachgetragen
    expect(r.activities[1]).toMatchObject({ type: "velo", distanceKm: 21.5 });
    expect(r.skipped).toBe(3);
    expect(r.days).toEqual([{ date: "2026-11-24", steps: 9123, restingHr: 61 }]);
  });
  it("Typ-Zuordnung", () => {
    expect(mapGarminType("indoor_cycling")).toBe("ergometer");
    expect(mapGarminType("elliptical")).toBe("crosstrainer");
    expect(mapGarminType("indoor_rowing")).toBe("rudergeraet");
    expect(mapGarminType("running")).toBe("laufen");
    expect(mapGarminType("strength_training")).toBeNull();
    expect(mapGarminType(undefined)).toBe("andere");
  });
  it("leere oder fehlerhafte Antwort", () => {
    expect(mapGarminResponse({}).activities).toEqual([]);
    expect(() => mapGarminResponse({ activities: "x" })).toThrow();
  });
});

describe("Gesamtübersicht", () => {
  const S = [
    { startedAt: new Date(2026, 10, 24, 7).toISOString(), type: "laufband" as const, durationMin: 40, distanceKm: 5, kcal: 400, avgHr: 120 },
    { startedAt: new Date(2026, 10, 25, 7).toISOString(), type: "laufband" as const, durationMin: 30.4, distanceKm: 3.5, avgHr: 150 },
    { startedAt: new Date(2026, 10, 10, 7).toISOString(), type: "velo" as const, durationMin: 60, distanceKm: 20, kcal: 500 },
  ];
  it("Zeitraum und Typen", () => {
    const w = cardioSummary(S, new Date(2026, 10, 23), new Date(2026, 10, 30), { low: 112, high: 130 });
    expect(w).toMatchObject({ sessions: 2, minutes: 70, distanceKm: 8.5, kcal: 400, zone2Sessions: 1 });
    const all = cardioSummary(S, null, new Date(2027, 0, 1), null);
    expect(all.sessions).toBe(3);
    expect(all.byType[0]).toMatchObject({ type: "laufband", sessions: 2, distanceKm: 8.5 });
  });
  it("Wochensummen der letzten Wochen", () => {
    const w = weeklyTotals(S, 3, new Date(2026, 10, 28));
    expect(w.map((x) => x.km)).toEqual([20, 0, 8.5]);
  });
});

describe("Garmin-Abrufzeitraum", () => {
  it("erstes Mal 14 Tage, danach ab dem Tag vor dem letzten Abruf, max. 31 Tage", () => {
    expect(garminRange(undefined, "2026-11-28")).toEqual({ from: "2026-11-15", to: "2026-11-28" });
    expect(garminRange("2026-11-27", "2026-11-28")).toEqual({ from: "2026-11-26", to: "2026-11-28" });
    expect(garminRange("2026-11-28", "2026-11-28")).toEqual({ from: "2026-11-27", to: "2026-11-28" });
    expect(garminRange("2026-06-01", "2026-11-28")).toEqual({ from: "2026-10-29", to: "2026-11-28" });
  });
});

describe("Dauer-Eingabe", () => {
  it("mm:ss, h:mm:ss, Minuten", () => {
    expect(parseDurationInput("10:01")).toBe(10);
    expect(parseDurationInput("10:30")).toBe(10.5);
    expect(parseDurationInput("1:05:30")).toBe(65.5);
    expect(parseDurationInput("40")).toBe(40);
    expect(parseDurationInput("40,5")).toBe(40.5);
    expect(parseDurationInput("10:75")).toBeNull();
    expect(parseDurationInput("abc")).toBeNull();
  });
});
