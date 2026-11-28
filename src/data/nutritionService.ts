import { computeTargets } from "@/domain/energy";
import type { Dish, MealSlot } from "@/domain/food";
import { dishFromTemplate, generateDish, type GeneratedDish, type MealTargets } from "@/domain/mealGenerator";
import type { Repositories } from "./index";

export class ProfileMissingError extends Error {
  constructor() {
    super("Bitte zuerst das Ernährungsprofil erfassen.");
  }
}

export async function slotTargets(r: Repositories, slot: MealSlot): Promise<MealTargets> {
  const profile = await r.profile.get();
  if (!profile) throw new ProfileMissingError();
  const m = computeTargets(profile).meals.find((x) => x.id === slot)!;
  return { kcal: m.kcal, protein: m.proteinG, carbs: m.carbsG, fat: m.fatG };
}

async function comboOf(r: Repositories, dish: Dish): Promise<string | null> {
  const map = await r.food.ingredientMap();
  const p = dish.items.find((i) => map.get(i.ingredientId)?.category === "protein");
  const c = dish.items.find((i) => map.get(i.ingredientId)?.category === "kohlenhydrat");
  return p && c ? `${p.ingredientId}|${c.ingredientId}` : null;
}

/**
 * Erzeugt ein Gericht für Datum und Mahlzeit, speichert es und trägt es im Tagesplan ein.
 * - `mode: "vorlage"` nutzt die Abend-Standardvorlage,
 * - `mode: "regel"` den regelbasierten Generator (beim Tauschen ohne die bisherige Kombination).
 */
export async function planMeal(
  r: Repositories,
  date: string,
  slot: MealSlot,
  mode: "regel" | "vorlage",
  seed: number = Date.now(),
): Promise<{ dish: Dish; result: GeneratedDish }> {
  const existing = await r.food.planEntry(date, slot);
  if (existing?.locked) throw new Error("Dieses Gericht ist gesperrt. Zuerst entsperren.");
  const target = await slotTargets(r, slot);
  const ingredients = await r.food.ingredientMap();
  const exclusions = await r.food.exclusionTerms();

  let result: GeneratedDish;
  if (mode === "vorlage") {
    const tpl = await r.food.template();
    if (!tpl) throw new Error("Keine Abendvorlage vorhanden.");
    result = dishFromTemplate(slot, tpl.name, tpl.items, target, ingredients, exclusions);
  } else {
    const avoid: string[] = [];
    if (existing) {
      const prev = await r.food.getDish(existing.dishId);
      const c = prev ? await comboOf(r, prev) : null;
      if (c) avoid.push(c);
    }
    result = generateDish({
      slot,
      target,
      ingredients,
      favoriteIds: await r.food.favoriteIngredientIds(),
      exclusions,
      recentCombos: await r.food.recentCombos(date),
      avoidCombos: avoid,
      seed,
    });
  }
  const dish = await r.food.saveDish(result.dish);
  await r.food.setPlan(date, slot, dish.id);
  return { dish, result };
}
