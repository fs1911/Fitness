import { describe, expect, it } from "vitest";
import { bmi, computeTargets, DEFAULT_MEALS, mifflinStJeor, splitMeals } from "@/domain/energy";
import type { UserProfile } from "@/domain/types";

// Neutrale Beispielwerte (keine echten Personendaten)
const profile: UserProfile = {
  id: "me",
  sex: "m",
  birthYear: 1996,
  heightCm: 180,
  weightKg: 100,
  goalWeightKg: 85,
  activityFactor: 1.45,
  deficitPct: 20,
  proteinPerKgGoal: 2,
  fatMinG: 70,
  fatMaxG: 90,
  meals: DEFAULT_MEALS,
  updatedAt: "",
};
const today = new Date(2026, 5, 1);

describe("Grundumsatz (Mifflin-St Jeor)", () => {
  it("Männer: 10·kg + 6,25·cm − 5·Alter + 5", () => {
    expect(mifflinStJeor({ sex: "m", weightKg: 80, heightCm: 180 }, 30)).toBe(1780);
  });
  it("Frauen: 10·kg + 6,25·cm − 5·Alter − 161", () => {
    expect(mifflinStJeor({ sex: "w", weightKg: 60, heightCm: 165 }, 40)).toBeCloseTo(1270.25);
  });
  it("BMI", () => {
    expect(bmi(100, 200)).toBe(25);
  });
});

describe("Zielwerte", () => {
  const t = computeTargets(profile, today);
  it("Gesamtumsatz und Zielkalorien mit Defizit", () => {
    // BMR = 1000 + 1125 − 150 + 5 = 1980; TDEE = 2871; −20 % = 2296,8 → 2300
    expect(t.age).toBe(30);
    expect(t.bmr).toBe(1980);
    expect(t.tdee).toBe(2871);
    expect(t.day.kcal).toBe(2300);
  });
  it("Protein aus Zielgewicht, Fett Mitte, Kohlenhydrate als Rest", () => {
    expect(t.day.proteinG).toBe(170);
    expect(t.day.fatG).toBe(80);
    // (2300 − 680 − 720) / 4 = 225
    expect(t.day.carbsG).toBe(225);
  });
  it("Zielverlust 0,7–1 % pro Woche", () => {
    expect(t.weeklyLossKg).toEqual({ min: 0.7, max: 1 });
  });
  it("warnt bei zu grossem Defizit", () => {
    expect(computeTargets({ ...profile, deficitPct: 30 }, today).warnings.join(" ")).toMatch(/Defizit über 25 %/);
    expect(t.warnings).toEqual([]);
  });
});

describe("Mahlzeitenverteilung", () => {
  it("Mittag als Hauptmahlzeit, Summen ≈ Tagesziel", () => {
    const day = { kcal: 3000, proteinG: 210, fatG: 80, carbsG: 0 };
    const [lunch, dinner] = splitMeals(day, DEFAULT_MEALS);
    expect(lunch.kcal).toBe(1650);
    expect(dinner.kcal).toBe(1350);
    expect(lunch.proteinG).toBe(100);
    expect(dinner.proteinG).toBe(110);
    expect(lunch.fatG + dinner.fatG).toBeCloseTo(80, -1);
  });
});
