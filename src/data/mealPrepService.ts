import { computeTargets } from "@/domain/energy";
import type { Dish, MealSlot } from "@/domain/food";
import { dishFromTemplate, generateDish, type MealTargets } from "@/domain/mealGenerator";
import {
  DEFAULT_PREP_SESSIONS,
  freestyleDates,
  sessionsForWeek,
  type PlannedMeal,
  type PrepSession,
  type PrepSessionConfig,
} from "@/domain/mealPrep";
import { nowIso } from "./db";
import type { Repositories } from "./index";
import { ProfileMissingError } from "./nutritionService";

export interface WeekData {
  weekStart: string;
  sessions: PrepSession[];
  freestyle: string[];
  meals: PlannedMeal[];
  locked: Set<string>;
  dayTarget: MealTargets;
  slotTargets: Record<MealSlot, MealTargets>;
}

async function config(r: Repositories): Promise<{ sessions: PrepSessionConfig[]; dinnerMode: "vorlage" | "generator" }> {
  const s = await r.settings.get();
  return { sessions: s.prepSessions ?? DEFAULT_PREP_SESSIONS, dinnerMode: s.dinnerMode ?? "vorlage" };
}

async function targets(r: Repositories) {
  const profile = await r.profile.get();
  if (!profile) throw new ProfileMissingError();
  const t = computeTargets(profile);
  const slot = (id: MealSlot): MealTargets => {
    const m = t.meals.find((x) => x.id === id)!;
    return { kcal: m.kcal, protein: m.proteinG, carbs: m.carbsG, fat: m.fatG };
  };
  return {
    day: { kcal: t.day.kcal, protein: t.day.proteinG, carbs: t.day.carbsG, fat: t.day.fatG },
    slots: { mittag: slot("mittag"), abend: slot("abend") } as Record<MealSlot, MealTargets>,
  };
}

/** Lädt Kochsessions, Freestyle-Tage und geplante Mahlzeiten einer Woche (Zyklus ab Sonntag). */
export async function loadWeek(r: Repositories, weekStart: string): Promise<WeekData> {
  const cfg = await config(r);
  const t = await targets(r);
  const sessions = sessionsForWeek(weekStart, cfg.sessions);
  const dates = [...new Set(sessions.flatMap((s) => s.coverDates))];
  const meals: PlannedMeal[] = [];
  const locked = new Set<string>();
  for (const date of dates) {
    for (const slot of ["mittag", "abend"] as MealSlot[]) {
      const entry = await r.food.planEntry(date, slot);
      if (!entry) continue;
      const dish = await r.food.getDish(entry.dishId);
      if (!dish) continue;
      meals.push({ date, slot, dish, portionFactor: entry.portionFactor });
      if (entry.locked) locked.add(entry.id);
    }
  }
  return {
    weekStart,
    sessions,
    freestyle: freestyleDates(weekStart, cfg.sessions),
    meals,
    locked,
    dayTarget: t.day,
    slotTargets: t.slots,
  };
}

/**
 * Plant eine Kochsession für eine Mahlzeit: ein Gericht für alle Verzehrtage der Session.
 * Vorgekochte Gerichte (mehr als 1 Tag) müssen meal-prep-tauglich sein und bis zum letzten
 * Verzehrtag halten. Gesperrte Tage bleiben unverändert.
 */
export async function planSessionSlot(
  r: Repositories,
  session: PrepSession,
  slot: MealSlot,
  seed: number,
  extraRecent: string[] = [],
): Promise<{ dish: Dish; combo: string } | null> {
  const free = [];
  for (const d of session.coverDates) {
    const e = await r.food.planEntry(d, slot);
    if (!e?.locked) free.push(d);
  }
  if (free.length === 0) return null;

  const cfg = await config(r);
  const t = await targets(r);
  const ingredients = await r.food.ingredientMap();
  const exclusions = await r.food.exclusionTerms();
  const multiDay = session.coverDates.length > 1;

  const prevCombos: string[] = [];
  for (const d of free) {
    const e = await r.food.planEntry(d, slot);
    const prev = e ? await r.food.getDish(e.dishId) : undefined;
    if (prev) {
      const p = prev.items.find((i) => ingredients.get(i.ingredientId)?.category === "protein");
      const c = prev.items.find((i) => ingredients.get(i.ingredientId)?.category === "kohlenhydrat");
      if (p && c) prevCombos.push(`${p.ingredientId}|${c.ingredientId}`);
    }
  }

  const result =
    slot === "abend" && cfg.dinnerMode === "vorlage"
      ? await (async () => {
          const tpl = await r.food.template();
          if (!tpl) throw new Error("Keine Abendvorlage vorhanden.");
          return dishFromTemplate(slot, tpl.name, tpl.items, t.slots[slot], ingredients, exclusions);
        })()
      : generateDish({
          slot,
          target: t.slots[slot],
          ingredients,
          favoriteIds: await r.food.favoriteIngredientIds(),
          exclusions,
          recentCombos: [...(await r.food.recentCombos(session.cookDate)), ...extraRecent],
          avoidCombos: prevCombos,
          seed,
          minShelfLifeDays: session.maxDaysAhead,
          requireMealPrep: multiDay,
        });

  const dish = await r.food.saveDish(result.dish);
  for (const d of free) await r.food.setPlan(d, slot, dish.id);
  return { dish, combo: result.combo };
}

/** Plant die ganze Woche: jede Kochsession, Mittag und Abend. Gesperrte Gerichte bleiben. */
export async function planWeek(r: Repositories, weekStart: string, seed: number = Date.now()): Promise<void> {
  const cfg = await config(r);
  const sessions = sessionsForWeek(weekStart, cfg.sessions);
  const used: string[] = [];
  let i = 0;
  for (const s of sessions) {
    for (const slot of ["mittag", "abend"] as MealSlot[]) {
      const res = await planSessionSlot(r, s, slot, seed + i++ * 7919, used);
      if (res) used.push(res.combo, res.combo);
    }
  }
}

export async function toggleStep(r: Repositories, cookDate: string, index: number) {
  const p = (await r.db.prepProgress.get(cookDate)) ?? { id: cookDate, doneSteps: [], updatedAt: nowIso() };
  const done = p.doneSteps.includes(index) ? p.doneSteps.filter((x) => x !== index) : [...p.doneSteps, index];
  await r.db.prepProgress.put({ ...p, doneSteps: done, updatedAt: nowIso() });
}

export async function toggleShopping(r: Repositories, weekStart: string, ingredientId: string) {
  const c = (await r.db.shoppingChecks.get(weekStart)) ?? { id: weekStart, checked: [], updatedAt: nowIso() };
  const checked = c.checked.includes(ingredientId) ? c.checked.filter((x) => x !== ingredientId) : [...c.checked, ingredientId];
  await r.db.shoppingChecks.put({ ...c, checked, updatedAt: nowIso() });
}

export async function saveFreestyle(
  r: Repositories,
  date: string,
  log: { level: "leicht" | "normal" | "schwer" | "frei"; kcal?: number; note?: string } | null,
) {
  if (!log) return r.db.freestyleLogs.delete(date);
  if (log.level === "frei" && !(log.kcal !== undefined && log.kcal >= 0 && log.kcal <= 10000)) {
    throw new Error("Bitte geschätzte kcal (0–10'000) eingeben.");
  }
  await r.db.freestyleLogs.put({ id: date, ...log, updatedAt: nowIso() });
}
