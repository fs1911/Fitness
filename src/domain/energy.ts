import type { MealSlotSetting, UserProfile } from "./types";

/** Aktivitätsfaktoren (PAL) mit verständlicher Beschreibung. */
export const ACTIVITY_FACTORS: { value: number; label: string }[] = [
  { value: 1.2, label: "1,2 – überwiegend sitzend, kaum Bewegung" },
  { value: 1.375, label: "1,375 – leicht aktiv (1–3 Trainings/Woche)" },
  { value: 1.45, label: "1,45 – 4 Krafttrainings/Woche, Büroalltag" },
  { value: 1.55, label: "1,55 – mässig aktiv (4–5 Trainings + viel Bewegung)" },
  { value: 1.725, label: "1,725 – sehr aktiv (körperliche Arbeit oder tägliches Training)" },
];

/** Standardverteilung: 2 Mahlzeiten, Mittag als Hauptmahlzeit. */
export const DEFAULT_MEALS: MealSlotSetting[] = [
  { id: "mittag", name: "Mittag", time: "12:00", kcalSharePct: 55, proteinSharePct: 48 },
  { id: "abend", name: "Abend", time: "19:00", kcalSharePct: 45, proteinSharePct: 52 },
];

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

export function ageInYear(birthYear: number, today: Date = new Date()): number {
  return today.getFullYear() - birthYear;
}

/** Grundumsatz nach Mifflin-St Jeor (kcal/Tag). */
export function mifflinStJeor(p: Pick<UserProfile, "sex" | "weightKg" | "heightCm">, age: number): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * age;
  return base + (p.sex === "m" ? 5 : -161);
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export interface MacroTargets {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export interface MealTarget extends MacroTargets {
  id: MealSlotSetting["id"];
  name: string;
  time: string;
}

export interface EnergyTargets {
  age: number;
  bmr: number;
  tdee: number;
  day: MacroTargets;
  meals: MealTarget[];
  bmi: number;
  /** Zielverlust 0,7–1 % Körpergewicht pro Woche. */
  weeklyLossKg: { min: number; max: number };
  warnings: string[];
}

const round = (n: number, step = 1) => Math.round(n / step) * step;

/**
 * Berechnet Grundumsatz, Gesamtumsatz, Zielkalorien und Makros aus dem Profil.
 * Protein aus dem Zielgewicht, Fett als Mitte des Fettbereichs, Kohlenhydrate als Rest.
 */
export function computeTargets(p: UserProfile, today: Date = new Date()): EnergyTargets {
  const age = ageInYear(p.birthYear, today);
  const bmr = mifflinStJeor(p, age);
  const tdee = bmr * p.activityFactor;
  const kcal = round(tdee * (1 - p.deficitPct / 100) + (p.kcalAdjustment ?? 0), 10);
  const proteinG = round(p.proteinPerKgGoal * p.goalWeightKg, 5);
  const fatG = round((p.fatMinG + p.fatMaxG) / 2, 5);
  const carbsG = Math.max(0, round((kcal - proteinG * KCAL_PER_G.protein - fatG * KCAL_PER_G.fat) / KCAL_PER_G.carbs, 5));
  const day: MacroTargets = { kcal, proteinG, fatG, carbsG };

  const meals = splitMeals(day, p.meals);

  const warnings: string[] = [];
  if (p.deficitPct > 25) warnings.push("Defizit über 25 % – schwer durchzuhalten und ungünstig für den Muskelerhalt.");
  if (kcal < bmr) warnings.push("Zielkalorien liegen unter dem Grundumsatz.");
  if (carbsG < 100) warnings.push("Sehr wenig Kohlenhydrate übrig – Protein oder Fett prüfen.");
  if (Math.abs(p.meals.reduce((s, m) => s + m.kcalSharePct, 0) - 100) > 0.5) {
    warnings.push("Die Kalorienanteile der Mahlzeiten ergeben nicht 100 %.");
  }

  return {
    age,
    bmr: round(bmr),
    tdee: round(tdee),
    day,
    meals,
    bmi: Math.round(bmi(p.weightKg, p.heightCm) * 10) / 10,
    weeklyLossKg: {
      min: Math.round(p.weightKg * 0.007 * 10) / 10,
      max: Math.round(p.weightKg * 0.01 * 10) / 10,
    },
    warnings,
  };
}

/**
 * Verteilt das Tagesziel auf die Mahlzeiten: kcal und Protein nach Anteil,
 * Fett proportional zu den Kalorien, Kohlenhydrate als Rest je Mahlzeit.
 */
export function splitMeals(day: MacroTargets, meals: MealSlotSetting[]): MealTarget[] {
  return meals.map((m) => {
    const kcal = round((day.kcal * m.kcalSharePct) / 100, 10);
    const proteinG = round((day.proteinG * m.proteinSharePct) / 100, 5);
    const fatG = round((day.fatG * m.kcalSharePct) / 100, 5);
    const carbsG = Math.max(0, round((kcal - proteinG * 4 - fatG * 9) / 4, 5));
    return { id: m.id, name: m.name, time: m.time, kcal, proteinG, fatG, carbsG };
  });
}

/** Kalorien aus Makros (für Plausibilitätsanzeigen). */
export function kcalFromMacros(m: Pick<MacroTargets, "proteinG" | "fatG" | "carbsG">): number {
  return m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9;
}
