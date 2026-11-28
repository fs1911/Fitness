import { describe, expect, it } from "vitest";
import { SEED_INGREDIENTS } from "@/data/seed/ingredients";
import type { Dish, Ingredient } from "@/domain/food";
import {
  aggregateItems,
  containersFor,
  cycleStart,
  dayCheck,
  freestyleDates,
  freestyleKcal,
  planningDates,
  sessionsForWeek,
  shoppingList,
  shoppingListText,
  type PlannedMeal,
} from "@/domain/mealPrep";

const ings = new Map<string, Ingredient>(
  SEED_INGREDIENTS.map((s) => [s.id, { ...s, aliases: s.aliases ?? [], freshBetter: !!s.freshBetter, source: "generic" as const, isSeed: true, createdAt: "", updatedAt: "" }]),
);
const it_ = (id: string, grams: number) => ({ ingredientId: id, name: ings.get(id)!.name, grams, per100: ings.get(id)!.per100 });
const dish = (name: string, items: ReturnType<typeof it_>[]): Dish => ({
  id: name,
  slot: "mittag",
  name,
  items,
  seasoning: [],
  steps: [],
  activeMinutes: 10,
  totalMinutes: 20,
  shelfLifeDays: 4,
  mealPrepOk: true,
  freshBetter: false,
  source: "regel",
  favorite: false,
  createdAt: "",
  updatedAt: "",
});

const WEEK = "2026-11-29"; // Sonntag

describe("Rhythmus", () => {
  it("Zyklus startet am Sonntag", () => {
    expect(cycleStart("2026-12-02")).toBe(WEEK); // Mittwoch → vorheriger Sonntag
    expect(cycleStart(WEEK)).toBe(WEEK);
  });
  it("So → Mo/Di, Di → Mi/Do, Do → Fr", () => {
    expect(sessionsForWeek(WEEK)).toEqual([
      { cookDate: "2026-11-29", coverDates: ["2026-11-30", "2026-12-01"], maxDaysAhead: 2 },
      { cookDate: "2026-12-01", coverDates: ["2026-12-02", "2026-12-03"], maxDaysAhead: 2 },
      { cookDate: "2026-12-03", coverDates: ["2026-12-04"], maxDaysAhead: 1 },
    ]);
  });
  it("Samstag und Sonntag sind Freestyle; Planungstage Mo–Fr", () => {
    expect(planningDates(WEEK)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
    expect(freestyleDates(WEEK)).toEqual(["2026-11-29", "2026-12-05"]);
  });
  it("eigener Rhythmus", () => {
    const s = sessionsForWeek(WEEK, [{ cookWeekday: 1, coversWeekdays: [1, 2, 3] }]);
    expect(s[0].coverDates).toEqual(["2026-12-01", "2026-12-02", "2026-12-07"]);
  });
});

describe("Kochsession", () => {
  const lunch = dish("Poulet mit Reis", [it_("ing-poulet", 300), it_("ing-reis", 250)]);
  const meals: PlannedMeal[] = [
    { date: "2026-11-30", slot: "mittag", dish: lunch, portionFactor: 1 },
    { date: "2026-12-01", slot: "mittag", dish: lunch, portionFactor: 1 },
    { date: "2026-12-04", slot: "mittag", dish: lunch, portionFactor: 1 },
  ];
  it("doppelte Rohmengen für 2 Tage, einfache für 1 Tag", () => {
    const [sun, , thu] = sessionsForWeek(WEEK);
    const two = aggregateItems(meals.filter((m) => sun.coverDates.includes(m.date)));
    expect(two.find((i) => i.ingredientId === "ing-poulet")!.grams).toBe(600);
    const one = aggregateItems(meals.filter((m) => thu.coverDates.includes(m.date)));
    expect(one.find((i) => i.ingredientId === "ing-reis")!.grams).toBe(250);
  });
  it("Behälter pro Verzehrtag und Mahlzeit", () => {
    const [sun] = sessionsForWeek(WEEK);
    expect(containersFor(sun, meals).map((c) => c.label)).toEqual(["Behälter 1: Montag-Mittag", "Behälter 2: Dienstag-Mittag"]);
  });
});

describe("Einkaufsliste", () => {
  const lunch = dish("Poulet mit Reis", [it_("ing-poulet", 300), it_("ing-reis", 250), it_("ing-brokkoli", 250)]);
  const meals: PlannedMeal[] = ["2026-11-30", "2026-12-01", "2026-12-02"].map((date) => ({ date, slot: "mittag" as const, dish: lunch, portionFactor: 1 }));
  it("summiert, gruppiert nach Abteilung und rundet auf Packungen", () => {
    const groups = shoppingList(meals, ings);
    const poulet = groups.flatMap((g) => g.items).find((i) => i.ingredientId === "ing-poulet")!;
    expect(poulet).toMatchObject({ neededG: 900, packSizeG: 500, packs: 2, buyG: 1000, department: "Fleisch & Fisch" });
    const reis = groups.flatMap((g) => g.items).find((i) => i.ingredientId === "ing-reis")!;
    expect(reis).toMatchObject({ neededG: 750, packs: 1 });
    expect(groups.map((g) => g.department)).toContain("Gemüse & Früchte");
  });
  it("Text-Export ohne abgehakte Vorräte", () => {
    const txt = shoppingListText(shoppingList(meals, ings), new Set(["ing-reis"]));
    expect(txt).toContain("Pouletbrust: 2 × 500 g (benötigt 900 g)");
    expect(txt).not.toContain("Reis");
  });
});

describe("Makro-Kontrolle und Freestyle", () => {
  it("warnt ab mehr als 5 % Abweichung pro Tag", () => {
    const lunch = dish("A", [it_("ing-poulet", 300), it_("ing-reis", 250)]);
    const meals: PlannedMeal[] = [{ date: "2026-11-30", slot: "mittag", dish: lunch, portionFactor: 1 }];
    const c = dayCheck("2026-11-30", meals, { kcal: 3000, protein: 210, carbs: 380, fat: 80 });
    expect(c.warn).toBe(true);
    const exact = dayCheck("2026-11-30", meals, { kcal: c.macros.kcal, protein: c.macros.protein, carbs: c.macros.carbs, fat: Math.max(1, c.macros.fat) });
    expect(exact.warn).toBe(false);
  });
  it("Freestyle: ohne Eintrag gilt das Tagesziel", () => {
    expect(freestyleKcal(3000)).toBe(3000);
    expect(freestyleKcal(3000, { level: "schwer" })).toBe(3900);
    expect(freestyleKcal(3000, { level: "frei", kcal: 2500 })).toBe(2500);
  });
});
