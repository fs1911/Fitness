import { describe, expect, it } from "vitest";
import { isDue, movingAverage, suggestAdjustment, trendLine, trendPerWeek, type WeightPoint } from "@/domain/bodyProgress";

/** Tägliche Werte ab Startdatum mit konstanter Veränderung pro Tag. */
function series(start: string, days: number, startKg: number, perDay: number): WeightPoint[] {
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: days }, (_, i) => {
    const dt = new Date(y, m - 1, d + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    return { date: iso, kg: Math.round((startKg + perDay * i) * 10) / 10 };
  });
}
const rice = { name: "Reis", per100: { kcal: 352, protein: 7, carbs: 78, fat: 0.6 } };

describe("Gewichtsverlauf", () => {
  it("7-Tage-Durchschnitt", () => {
    const pts = series("2026-11-01", 8, 100, -0.1);
    const avg = movingAverage(pts);
    expect(avg[0].avg).toBe(100);
    expect(avg[6].avg).toBe(99.7); // Mittel 100…99,4
    expect(avg[7].avg).toBe(99.6); // Fenster verschiebt sich
  });
  it("Trend pro Woche aus linearer Regression", () => {
    expect(trendPerWeek(series("2026-11-01", 14, 100, -0.15))).toBeCloseTo(-1.05, 1);
    expect(trendPerWeek(series("2026-11-01", 2, 100, -0.15))).toBeNull();
    expect(trendLine(series("2026-11-01", 5, 100, -0.1))[4].kg).toBeCloseTo(99.6, 1);
  });
});

describe("Anpassungsregel", () => {
  it("zu langsam (< 0,7 kg/Woche) → Reduktion um ca. 150–200 kcal als Gramm Reis", () => {
    const s = suggestAdjustment({ weights: series("2026-11-01", 15, 160, -0.05), today: "2026-11-15", carbSource: rice })!;
    expect(s.kind).toBe("reduce");
    expect(s.grams).toBe(50);
    expect(s.deltaKcal).toBe(-176);
    expect(Math.abs(s.deltaKcal)).toBeGreaterThanOrEqual(150);
    expect(Math.abs(s.deltaKcal)).toBeLessThanOrEqual(200);
    expect(s.description).toBe("−50 g Reis (roh) pro Tag ≈ −176 kcal");
  });
  it("zu schnell (> 1,5 kg/Woche) → Erhöhung", () => {
    const s = suggestAdjustment({ weights: series("2026-11-01", 15, 160, -0.3), today: "2026-11-15", carbSource: rice })!;
    expect(s.kind).toBe("increase");
    expect(s.deltaKcal).toBeGreaterThan(0);
  });
  it("im Zielbereich kein Vorschlag", () => {
    expect(suggestAdjustment({ weights: series("2026-11-01", 15, 160, -0.15), today: "2026-11-15", carbSource: rice })).toBeNull();
  });
  it("frühestens nach 2 Wochen Daten und 2 Wochen nach der letzten Anpassung", () => {
    expect(suggestAdjustment({ weights: series("2026-11-05", 10, 160, 0), today: "2026-11-14" })).toBeNull();
    expect(
      suggestAdjustment({ weights: series("2026-11-01", 15, 160, 0), today: "2026-11-15", lastAdjustmentDate: "2026-11-08" }),
    ).toBeNull();
  });
  it("zu wenige Messungen pro Woche → kein Vorschlag", () => {
    const sparse = series("2026-11-01", 15, 160, 0).filter((_, i) => i % 4 === 0);
    expect(suggestAdjustment({ weights: sparse, today: "2026-11-15" })).toBeNull();
  });
});

describe("Fälligkeit", () => {
  it("Umfänge alle 14 Tage, Fotos alle 28 Tage", () => {
    expect(isDue(undefined, "2026-11-15", 14)).toBe(true);
    expect(isDue("2026-11-05", "2026-11-15", 14)).toBe(false);
    expect(isDue("2026-11-01", "2026-11-15", 14)).toBe(true);
    expect(isDue("2026-10-20", "2026-11-15", 28)).toBe(false);
  });
});
