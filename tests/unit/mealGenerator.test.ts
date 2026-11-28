import { describe, expect, it } from "vitest";
import { SEED_EVENING_TEMPLATE, SEED_FAVORITE_INGREDIENTS, SEED_INGREDIENTS } from "@/data/seed/ingredients";
import { DEFAULT_EXCLUSIONS, isExcluded, macrosOf, matchExclusion, type Ingredient } from "@/domain/food";
import { dishFromTemplate, generateDish, GeneratorError, scaleItems } from "@/domain/mealGenerator";

const ings = new Map<string, Ingredient>(
  SEED_INGREDIENTS.map((s) => [
    s.id,
    { ...s, aliases: s.aliases ?? [], freshBetter: !!s.freshBetter, source: "generic" as const, isSeed: true, createdAt: "", updatedAt: "" },
  ]),
);
const lunch = { kcal: 1650, protein: 100, carbs: 210, fat: 45 };
const allFavs = SEED_INGREDIENTS.map((s) => s.id);

describe("Ausschlüsse", () => {
  it("erkennt Begriffe inkl. Synonymen und Umlauten", () => {
    expect(matchExclusion("Baumnüsse geröstet", DEFAULT_EXCLUSIONS)).toBe("Nüsse");
    expect(matchExclusion("Zucchini", DEFAULT_EXCLUSIONS)).toBe("Zucchetti");
    expect(matchExclusion("Räucherlachs", DEFAULT_EXCLUSIONS)).toBe("Lachs");
    expect(matchExclusion("Pouletbrust", DEFAULT_EXCLUSIONS)).toBeNull();
  });
  it("die Zutatendatenbank enthält keine ausgeschlossenen Zutaten", () => {
    for (const i of ings.values()) expect(isExcluded(i, DEFAULT_EXCLUSIONS)).toBe(false);
  });
  it("ausgeschlossene Zutaten erscheinen nie im Ergebnis – auch wenn sie Favoriten sind", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = generateDish({ slot: "mittag", target: lunch, ingredients: ings, favoriteIds: allFavs, exclusions: ["Reis", "Poulet", "Brokkoli"], seed });
      expect(r.dish.items.some((i) => /reis|poulet|brokkoli/i.test(i.name))).toBe(false);
    }
  });
  it("ohne Protein- oder Kohlenhydratfavorit klare Fehlermeldung", () => {
    expect(() =>
      generateDish({ slot: "mittag", target: lunch, ingredients: ings, favoriteIds: ["ing-brokkoli"], exclusions: [], seed: 1 }),
    ).toThrow(GeneratorError);
  });
});

describe("Zielwerte", () => {
  it("trifft kcal, Protein, KH und Fett innerhalb ±5 % (Start-Lieblingsliste)", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const r = generateDish({ slot: "mittag", target: lunch, ingredients: ings, favoriteIds: SEED_FAVORITE_INGREDIENTS, exclusions: [], seed });
      expect(r.withinTolerance).toBe(true);
      for (const v of Object.values(r.deviation)) expect(Math.abs(v)).toBeLessThanOrEqual(0.05);
      expect(r.macros).toEqual(macrosOf(r.dish.items));
    }
  });
  it("auch mit breiter Lieblingsliste und anderen Zielen meist innerhalb ±5 %", () => {
    const target = { kcal: 1350, protein: 110, carbs: 150, fat: 35 };
    let ok = 0;
    for (let seed = 1; seed <= 50; seed++) {
      if (generateDish({ slot: "abend", target, ingredients: ings, favoriteIds: allFavs, exclusions: DEFAULT_EXCLUSIONS, seed }).withinTolerance) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(45);
  });
  it("Mittag nutzt ein gegartes Protein und bleibt bei max. 30 Min aktiver Zeit", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const r = generateDish({ slot: "mittag", target: lunch, ingredients: ings, favoriteIds: allFavs, exclusions: [], seed });
      const protein = r.dish.items.map((i) => ings.get(i.ingredientId)!).find((i) => i.category === "protein")!;
      expect(protein.cookMethod).not.toBe("keine");
      expect(r.dish.activeMinutes).toBeLessThanOrEqual(30);
      expect(r.dish.steps.length).toBeGreaterThan(1);
    }
  });
});

describe("Abwechslung und Tauschen", () => {
  it("meidet Kombinationen, die in den letzten 7 Tagen schon 2× vorkamen", () => {
    const recent = ["ing-poulet|ing-reis", "ing-poulet|ing-reis"];
    for (let seed = 1; seed <= 20; seed++) {
      const r = generateDish({ slot: "mittag", target: lunch, ingredients: ings, favoriteIds: SEED_FAVORITE_INGREDIENTS, exclusions: [], recentCombos: recent, seed });
      expect(r.combo).not.toBe("ing-poulet|ing-reis");
    }
  });
  it("Tauschen liefert eine andere Kombination mit ähnlichen Makros", () => {
    const first = generateDish({ slot: "mittag", target: lunch, ingredients: ings, favoriteIds: allFavs, exclusions: [], seed: 3 });
    const swap = generateDish({ slot: "mittag", target: lunch, ingredients: ings, favoriteIds: allFavs, exclusions: [], avoidCombos: [first.combo], seed: 4 });
    expect(swap.combo).not.toBe(first.combo);
    expect(Math.abs(swap.deviation.kcal)).toBeLessThanOrEqual(0.05);
  });
});

describe("Vorlage und Portion", () => {
  it("Abendvorlage: Brot und Banane werden auf kcal und Kohlenhydrate gelöst", () => {
    const target = { kcal: 1350, protein: 110, carbs: 150, fat: 35 };
    const r = dishFromTemplate("abend", "Abend-Standard", SEED_EVENING_TEMPLATE, target, ings, DEFAULT_EXCLUSIONS);
    expect(Math.abs(r.deviation.kcal)).toBeLessThanOrEqual(0.05);
    expect(r.dish.items.find((i) => i.ingredientId === "ing-huettenkaese")!.grams).toBe(500);
    expect(r.dish.items.find((i) => i.ingredientId === "ing-buendnerfleisch")!.grams).toBe(100);
    expect(r.dish.source).toBe("vorlage");
  });
  it("Portion skaliert alle Rohgewichte", () => {
    const items = [{ ingredientId: "ing-reis", name: "Reis", grams: 200, per100: ings.get("ing-reis")!.per100 }];
    expect(scaleItems(items, 1.1)[0].grams).toBe(220);
    expect(macrosOf(scaleItems(items, 0.9)).kcal).toBe(Math.round(3.52 * 180));
  });
});
