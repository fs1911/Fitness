import type { Ingredient } from "./food";

const DAY = 86_400_000;
const toTime = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};
const round1 = (n: number) => Math.round(n * 10) / 10;

export interface WeightPoint {
  date: string;
  kg: number;
}

/** 7-Tage-Durchschnitt je Messtag (Mittel aller Messungen der letzten 7 Kalendertage inkl. heute). */
export function movingAverage(points: WeightPoint[], days = 7): { date: string; avg: number }[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p) => {
    const t = toTime(p.date);
    const window = sorted.filter((q) => {
      const tq = toTime(q.date);
      return tq <= t && tq > t - days * DAY;
    });
    return { date: p.date, avg: round1(window.reduce((s, q) => s + q.kg, 0) / window.length) };
  });
}

/** Lineare Regression: Veränderung in kg pro Woche (negativ = Abnahme). */
export function trendPerWeek(points: WeightPoint[]): number | null {
  if (points.length < 3) return null;
  const xs = points.map((p) => toTime(p.date) / DAY);
  const ys = points.map((p) => p.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  if (den === 0) return null;
  return Math.round((num / den) * 7 * 100) / 100;
}

/** Trendlinie für das Diagramm (Wert der Regression an jedem Messtag). */
export function trendLine(points: WeightPoint[]): { date: string; kg: number }[] {
  if (points.length < 3) return [];
  const xs = points.map((p) => toTime(p.date) / DAY);
  const ys = points.map((p) => p.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  return points.map((p, i) => ({ date: p.date, kg: round1(my + slope * (xs[i] - mx)) }));
}

export interface AdjustmentSuggestion {
  kind: "reduce" | "increase";
  /** Wochenschnitt-Veränderung (kg, positiv = Abnahme). */
  weeklyLossKg: number;
  deltaKcal: number;
  /** Konkrete Umsetzung als Rohgewicht. */
  grams: number;
  ingredientName: string;
  description: string;
}

export interface AdjustmentRuleInput {
  weights: WeightPoint[];
  today: string;
  /** Letzte bestätigte oder abgelehnte Anpassung (Datum) – frühestens 2 Wochen danach erneut. */
  lastAdjustmentDate?: string;
  /** Hauptkohlenhydratquelle für die Umrechnung in Gramm. */
  carbSource?: Pick<Ingredient, "name" | "per100">;
  minLossKg?: number;
  maxLossKg?: number;
  stepKcal?: number;
}

/**
 * Anpassungsregel (frühestens 2 Wochen nach Start bzw. letzter Anpassung):
 * Wochenschnitt der letzten 7 Tage vs. der 7 Tage davor.
 * - Abnahme < 0,7 kg → ca. −175 kcal (150–200) als weniger Rohgewicht der Kohlenhydratquelle,
 * - Abnahme > 1,5 kg → ca. +175 kcal.
 * Jede Anpassung muss bestätigt werden.
 */
export function suggestAdjustment(input: AdjustmentRuleInput): AdjustmentSuggestion | null {
  const { weights, today } = input;
  const minLoss = input.minLossKg ?? 0.7;
  const maxLoss = input.maxLossKg ?? 1.5;
  const step = input.stepKcal ?? 175;
  const t = toTime(today);
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return null;
  const first = toTime(sorted[0].date);
  if (t - first < 13 * DAY) return null; // noch keine 2 Wochen Daten
  if (input.lastAdjustmentDate && t - toTime(input.lastAdjustmentDate) < 14 * DAY) return null;

  const inRange = (from: number, to: number) => sorted.filter((p) => toTime(p.date) > t - from * DAY && toTime(p.date) <= t - to * DAY);
  const current = inRange(7, 0);
  const previous = inRange(14, 7);
  if (current.length < 3 || previous.length < 3) return null;
  const avg = (ps: WeightPoint[]) => ps.reduce((s, p) => s + p.kg, 0) / ps.length;
  const loss = Math.round((avg(previous) - avg(current)) * 100) / 100;

  let kind: AdjustmentSuggestion["kind"] | null = null;
  if (loss < minLoss) kind = "reduce";
  else if (loss > maxLoss) kind = "increase";
  if (!kind) return null;

  const carb = input.carbSource ?? { name: "Reis", per100: { kcal: 352, protein: 7, carbs: 78, fat: 0.6 } };
  const grams = Math.max(5, Math.round(((step / carb.per100.kcal) * 100) / 5) * 5);
  const deltaKcal = Math.round((grams * carb.per100.kcal) / 100) * (kind === "reduce" ? -1 : 1);
  return {
    kind,
    weeklyLossKg: loss,
    deltaKcal,
    grams,
    ingredientName: carb.name,
    description: `${kind === "reduce" ? "−" : "+"}${grams} g ${carb.name} (roh) pro Tag ≈ ${deltaKcal > 0 ? "+" : "−"}${Math.abs(deltaKcal)} kcal`,
  };
}

/** Fälligkeit: Umfänge alle 14 Tage, Fotos alle 28 Tage. */
export function isDue(lastDate: string | undefined, today: string, everyDays: number): boolean {
  if (!lastDate) return true;
  return toTime(today) - toTime(lastDate) >= everyDays * DAY;
}

export const WEIGHT_RANGE = { min: 30, max: 400 };
export const GIRTH_RANGE = { min: 20, max: 250 };
