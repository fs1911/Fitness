import { z } from "zod";
import {
  DEPARTMENTS,
  FOOD_CATEGORIES,
  isExcluded,
  matchExclusion,
  type Dish,
  type FoodCategory,
  type Ingredient,
  type MealPlanEntry,
  type MealSlot,
  type Per100,
  exclusionId,
  ingredientPrefId,
} from "@/domain/food";
import type { DishDraft } from "@/domain/mealGenerator";
import { type FitnessDB, newId, nowIso } from "../db";

export const per100Schema = z
  .object({
    kcal: z.number().min(0).max(950),
    protein: z.number().min(0).max(100),
    carbs: z.number().min(0).max(100),
    fat: z.number().min(0).max(100),
  })
  .refine((p) => p.protein + p.carbs + p.fat <= 100.5, { message: "Protein + Kohlenhydrate + Fett dürfen 100 g nicht übersteigen." })
  .refine((p) => Math.abs(p.protein * 4 + p.carbs * 4 + p.fat * 9 - p.kcal) <= Math.max(40, p.kcal * 0.25), {
    message: "kcal passen nicht zu den Makros (Protein/KH 4 kcal, Fett 9 kcal pro g) – bitte Etikett prüfen.",
  });

export interface IngredientInput {
  name: string;
  category: FoodCategory;
  per100: Per100;
  packSizeG?: number;
  department: Ingredient["department"];
  shelfLifeDays?: number;
}

const ingredientInputSchema = z.object({
  name: z.string().trim().min(2, "Name zu kurz.").max(60),
  category: z.enum(FOOD_CATEGORIES),
  per100: per100Schema,
  packSizeG: z.number().positive().max(10000).optional(),
  department: z.enum(DEPARTMENTS),
  shelfLifeDays: z.number().int().min(0).max(365).optional(),
});

export class ExcludedIngredientError extends Error {}

export function createFoodRepository(db: FitnessDB) {
  const repo = {
    // ---------- Zutaten ----------
    async ingredients(): Promise<Ingredient[]> {
      return (await db.ingredients.toArray()).sort((a, b) => a.name.localeCompare(b.name, "de-CH"));
    },
    async ingredientMap(): Promise<Map<string, Ingredient>> {
      return new Map((await db.ingredients.toArray()).map((i) => [i.id, i]));
    },

    /** Eigene Zutat mit Etikettwerten anlegen. Ausgeschlossene Zutaten werden abgelehnt. */
    async addIngredient(input: IngredientInput): Promise<Ingredient> {
      const parsed = ingredientInputSchema.safeParse(input);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Ungültige Zutat.");
      const terms = await repo.exclusionTerms();
      const hit = matchExclusion(parsed.data.name, terms);
      if (hit) throw new ExcludedIngredientError(`„${parsed.data.name}“ steht auf der Ausschlussliste (${hit}).`);
      const now = nowIso();
      const methodByCat: Record<FoodCategory, Ingredient["cookMethod"]> = {
        protein: "braten",
        kohlenhydrat: "kochen",
        gemuese: "daempfen",
        sauce: "keine",
        sonstiges: "roh",
      };
      const ing: Ingredient = {
        id: newId(),
        name: parsed.data.name,
        aliases: [],
        category: parsed.data.category,
        per100: parsed.data.per100,
        packSizeG: parsed.data.packSizeG,
        department: parsed.data.department,
        shelfLifeDays: parsed.data.shelfLifeDays ?? 3,
        freshBetter: false,
        cookMethod: methodByCat[parsed.data.category],
        cookMinutes: parsed.data.category === "protein" ? 10 : parsed.data.category === "kohlenhydrat" ? 15 : 6,
        minG: 0,
        maxG: parsed.data.category === "kohlenhydrat" ? 400 : 500,
        defaultG: parsed.data.category === "gemuese" ? 200 : parsed.data.category === "sauce" ? 30 : undefined,
        source: "own",
        isSeed: false,
        createdAt: now,
        updatedAt: now,
      };
      await db.ingredients.add(ing);
      return ing;
    },

    // ---------- Lieblingsliste ----------
    prefs() {
      return db.foodPrefs.toArray();
    },
    async favoriteIngredientIds(): Promise<string[]> {
      const prefs = await db.foodPrefs.where("kind").equals("ingredient").toArray();
      return prefs.map((p) => p.ingredientId!).filter(Boolean);
    },
    async addFavoriteIngredient(ingredientId: string) {
      const ing = await db.ingredients.get(ingredientId);
      if (!ing) throw new Error("Zutat nicht gefunden.");
      if (isExcluded(ing, await repo.exclusionTerms())) {
        throw new ExcludedIngredientError(`„${ing.name}“ steht auf der Ausschlussliste.`);
      }
      const exists = await db.foodPrefs.where("ingredientId").equals(ingredientId).first();
      if (exists) return exists;
      const now = nowIso();
      const pref = { id: ingredientPrefId(ingredientId), kind: "ingredient" as const, ingredientId, favorite: false, createdAt: now, updatedAt: now };
      await db.foodPrefs.add(pref);
      return pref;
    },
    async addFavoriteDish(name: string, ingredientIds: string[]) {
      if (name.trim().length < 2) throw new Error("Name des Gerichts fehlt.");
      const terms = await repo.exclusionTerms();
      if (matchExclusion(name, terms)) throw new ExcludedIngredientError("Das Gericht enthält eine ausgeschlossene Zutat.");
      for (const id of ingredientIds) {
        const ing = await db.ingredients.get(id);
        if (ing && isExcluded(ing, terms)) throw new ExcludedIngredientError(`„${ing.name}“ steht auf der Ausschlussliste.`);
      }
      const now = nowIso();
      await db.foodPrefs.add({ id: newId(), kind: "dish", dishName: name.trim(), dishIngredientIds: ingredientIds, favorite: false, createdAt: now, updatedAt: now });
    },
    async togglePrefFavorite(id: string) {
      const p = await db.foodPrefs.get(id);
      if (p) await db.foodPrefs.update(id, { favorite: !p.favorite, updatedAt: nowIso() });
    },
    removePref(id: string) {
      return db.foodPrefs.delete(id);
    },

    // ---------- Ausschlüsse ----------
    exclusions() {
      return db.exclusions.toArray();
    },
    async exclusionTerms(): Promise<string[]> {
      return (await db.exclusions.toArray()).map((e) => e.term);
    },
    /** Ausschluss hinzufügen – entfernt passende Einträge aus der Lieblingsliste. */
    async addExclusion(term: string) {
      const t = term.trim();
      if (t.length < 2) throw new Error("Begriff zu kurz.");
      const existing = await repo.exclusionTerms();
      if (existing.some((e) => e.toLowerCase() === t.toLowerCase())) return;
      await db.transaction("rw", db.exclusions, db.foodPrefs, db.ingredients, async () => {
        await db.exclusions.put({ id: exclusionId(t), term: t, createdAt: nowIso() });
        const prefs = await db.foodPrefs.toArray();
        for (const p of prefs) {
          const ing = p.ingredientId ? await db.ingredients.get(p.ingredientId) : undefined;
          if ((ing && isExcluded(ing, [t])) || (p.dishName && matchExclusion(p.dishName, [t]))) await db.foodPrefs.delete(p.id);
        }
      });
    },
    removeExclusion(id: string) {
      return db.exclusions.delete(id);
    },

    // ---------- Gerichte & Tagesplan ----------
    async saveDish(draft: DishDraft, favorite = false): Promise<Dish> {
      const now = nowIso();
      const dish: Dish = { ...draft, id: newId(), favorite, createdAt: now, updatedAt: now };
      await db.dishes.add(dish);
      return dish;
    },
    getDish(id: string) {
      return db.dishes.get(id);
    },
    async toggleDishFavorite(id: string) {
      const d = await db.dishes.get(id);
      if (d) await db.dishes.update(id, { favorite: !d.favorite, updatedAt: nowIso() });
    },
    favoriteDishes() {
      return db.dishes.filter((d) => d.favorite).toArray();
    },

    planEntry(date: string, slot: MealSlot) {
      return db.mealPlans.get(`${date}|${slot}`);
    },
    async setPlan(date: string, slot: MealSlot, dishId: string): Promise<MealPlanEntry> {
      const entry: MealPlanEntry = { id: `${date}|${slot}`, date, slot, dishId, locked: false, portionFactor: 1, updatedAt: nowIso() };
      const existing = await db.mealPlans.get(entry.id);
      if (existing?.locked) throw new Error("Dieses Gericht ist gesperrt. Zuerst entsperren.");
      await db.mealPlans.put(entry);
      return entry;
    },
    async setLocked(date: string, slot: MealSlot, locked: boolean) {
      await db.mealPlans.update(`${date}|${slot}`, { locked, updatedAt: nowIso() });
    },
    async setPortion(date: string, slot: MealSlot, factor: number) {
      const f = Math.round(Math.min(1.2, Math.max(0.8, factor)) * 100) / 100;
      await db.mealPlans.update(`${date}|${slot}`, { portionFactor: f, updatedAt: nowIso() });
    },
    /** Protein/Kohlenhydrat-Kombinationen der letzten 7 Tage (für Abwechslung). */
    async recentCombos(beforeDate: string): Promise<string[]> {
      const from = new Date(`${beforeDate}T00:00:00`);
      from.setDate(from.getDate() - 7);
      const fromIso = from.toISOString().slice(0, 10);
      const entries = await db.mealPlans.where("date").between(fromIso, beforeDate, true, false).toArray();
      const combos: string[] = [];
      for (const e of entries) {
        const d = await db.dishes.get(e.dishId);
        if (!d) continue;
        const ings = await Promise.all(d.items.map((i) => db.ingredients.get(i.ingredientId)));
        const p = ings.find((i) => i?.category === "protein");
        const c = ings.find((i) => i?.category === "kohlenhydrat");
        if (p && c) combos.push(`${p.id}|${c.id}`);
      }
      return combos;
    },

    // ---------- Vorlage ----------
    template() {
      return db.mealTemplates.get("abend-standard");
    },
    async saveTemplateItems(items: { ingredientId: string; grams: number; adjustable: boolean }[]) {
      const tpl = await db.mealTemplates.get("abend-standard");
      if (!tpl) throw new Error("Vorlage nicht gefunden.");
      if (items.some((i) => !(i.grams >= 0 && i.grams <= 1500))) throw new Error("Mengen zwischen 0 und 1500 g.");
      await db.mealTemplates.put({ ...tpl, items, updatedAt: nowIso() });
    },
  };
  return repo;
}

export type FoodRepository = ReturnType<typeof createFoodRepository>;
