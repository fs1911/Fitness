import { toDateInputValue } from "./format";
import { macrosOf, type Department, type Dish, type DishItem, type Ingredient, type MealSlot, type Per100 } from "./food";
import { deviationOf, scaleItems, TOLERANCE, type MealTargets } from "./mealGenerator";

/** Kochtag (Wochentag, 0 = Sonntag) → Verzehrtage (Wochentage). */
export interface PrepSessionConfig {
  cookWeekday: number;
  coversWeekdays: number[];
}

/** Standard: So → Mo/Di, Di → Mi/Do, Do → Fr. Sa und So sind Freestyle. */
export const DEFAULT_PREP_SESSIONS: PrepSessionConfig[] = [
  { cookWeekday: 0, coversWeekdays: [1, 2] },
  { cookWeekday: 2, coversWeekdays: [3, 4] },
  { cookWeekday: 4, coversWeekdays: [5] },
];

export const WEEKDAY_LABELS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
export const WEEKDAY_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function parse(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date: string, days: number): string {
  const d = parse(date);
  d.setDate(d.getDate() + days);
  return toDateInputValue(d);
}

export function weekdayOf(date: string): number {
  return parse(date).getDay();
}

/** Der Wochenzyklus startet jeden Sonntag. */
export function cycleStart(date: string | Date): string {
  const d = typeof date === "string" ? parse(date) : new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return toDateInputValue(d);
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export interface PrepSession {
  cookDate: string;
  coverDates: string[];
  /** Grösster Abstand Kochtag → Verzehr (Tage) = benötigte Haltbarkeit. */
  maxDaysAhead: number;
}

/**
 * Kochsessions einer Woche (Zyklus ab Sonntag). Verzehrtage liegen immer nach dem
 * Kochtag; ein Verzehrtag vor dem Kochtag (z. B. So → Mo) wird in der Folgewoche gezählt.
 */
export function sessionsForWeek(weekStart: string, config: PrepSessionConfig[] = DEFAULT_PREP_SESSIONS): PrepSession[] {
  return config
    .map((c) => {
      const cookDate = addDays(weekStart, c.cookWeekday);
      const coverDates = c.coversWeekdays.map((w) => addDays(cookDate, ((w - c.cookWeekday + 7) % 7) || 7)).sort();
      const maxDaysAhead = Math.max(0, ...coverDates.map((d) => Math.round((parse(d).getTime() - parse(cookDate).getTime()) / 86_400_000)));
      return { cookDate, coverDates, maxDaysAhead };
    })
    .sort((a, b) => a.cookDate.localeCompare(b.cookDate));
}

/** Planungstage (mit Mahlzeiten) einer Woche, Montag bis Samstag inkl. Sonntag des Zyklus. */
export function planningDates(weekStart: string, config: PrepSessionConfig[] = DEFAULT_PREP_SESSIONS): string[] {
  const dates = new Set(sessionsForWeek(weekStart, config).flatMap((s) => s.coverDates));
  return [...dates].sort();
}

/** Freestyle-Tage: Tage des Zyklus ohne geplante Mahlzeiten. */
export function freestyleDates(weekStart: string, config: PrepSessionConfig[] = DEFAULT_PREP_SESSIONS): string[] {
  const plan = new Set(planningDates(weekStart, config));
  return weekDates(weekStart).filter((d) => !plan.has(d));
}

// ---------- Mengen ----------

export interface PlannedMeal {
  date: string;
  slot: MealSlot;
  dish: Dish;
  portionFactor: number;
}

/** Summiert Rohmengen über mehrere geplante Mahlzeiten (Portion berücksichtigt). */
export function aggregateItems(meals: PlannedMeal[]): DishItem[] {
  const map = new Map<string, DishItem>();
  for (const m of meals) {
    for (const i of scaleItems(m.dish.items, m.portionFactor)) {
      const prev = map.get(i.ingredientId);
      map.set(i.ingredientId, prev ? { ...prev, grams: prev.grams + i.grams } : { ...i });
    }
  }
  return [...map.values()].filter((i) => i.grams > 0);
}

export interface Container {
  label: string;
  date: string;
  slot: MealSlot;
  dishName: string;
  items: DishItem[];
}

/** Behälter-Zuordnung: ein Behälter pro Verzehrtag und Mahlzeit. */
export function containersFor(session: PrepSession, meals: PlannedMeal[]): Container[] {
  const order: MealSlot[] = ["mittag", "abend"];
  const list = meals
    .filter((m) => session.coverDates.includes(m.date))
    .sort((a, b) => a.date.localeCompare(b.date) || order.indexOf(a.slot) - order.indexOf(b.slot));
  return list.map((m, i) => ({
    label: `Behälter ${i + 1}: ${WEEKDAY_LABELS[weekdayOf(m.date)]}-${m.slot === "mittag" ? "Mittag" : "Abend"}`,
    date: m.date,
    slot: m.slot,
    dishName: m.dish.name,
    items: scaleItems(m.dish.items, m.portionFactor),
  }));
}

// ---------- Einkaufsliste ----------

export interface ShoppingItem {
  ingredientId: string;
  name: string;
  department: Department;
  neededG: number;
  packSizeG?: number;
  packs?: number;
  /** Eingekaufte Menge bei Rundung auf ganze Packungen. */
  buyG: number;
}

export interface ShoppingGroup {
  department: Department;
  items: ShoppingItem[];
}

/** Einkaufsliste aus den geplanten Mahlzeiten (nur Planungstage), nach Abteilung, auf Packungen gerundet. */
export function shoppingList(meals: PlannedMeal[], ingredients: Map<string, Ingredient>): ShoppingGroup[] {
  const totals = aggregateItems(meals);
  const items: ShoppingItem[] = totals.map((t) => {
    const ing = ingredients.get(t.ingredientId);
    const pack = ing?.packSizeG;
    const packs = pack ? Math.ceil(t.grams / pack) : undefined;
    return {
      ingredientId: t.ingredientId,
      name: ing?.name ?? t.name,
      department: ing?.department ?? "Saucen, Öle & Gewürze",
      neededG: t.grams,
      packSizeG: pack,
      packs,
      buyG: pack && packs ? packs * pack : t.grams,
    };
  });
  const groups = new Map<Department, ShoppingItem[]>();
  for (const i of items) groups.set(i.department, [...(groups.get(i.department) ?? []), i]);
  return [...groups.entries()]
    .map(([department, list]) => ({ department, items: list.sort((a, b) => a.name.localeCompare(b.name, "de-CH")) }))
    .sort((a, b) => a.department.localeCompare(b.department, "de-CH"));
}

export function shoppingListText(groups: ShoppingGroup[], checked: Set<string> = new Set()): string {
  const lines: string[] = [];
  for (const g of groups) {
    const open = g.items.filter((i) => !checked.has(i.ingredientId));
    if (open.length === 0) continue;
    lines.push(g.department);
    for (const i of open) {
      lines.push(
        i.packs && i.packSizeG
          ? `- ${i.name}: ${i.packs} × ${i.packSizeG} g (benötigt ${i.neededG} g)`
          : `- ${i.name}: ${i.neededG} g`,
      );
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

// ---------- Makro-Kontrolle ----------

export interface DayCheck {
  date: string;
  macros: Per100;
  deviation: MealTargets;
  warn: boolean;
}

export function dayCheck(date: string, meals: PlannedMeal[], dayTarget: MealTargets): DayCheck {
  const items = meals.filter((m) => m.date === date).flatMap((m) => scaleItems(m.dish.items, m.portionFactor));
  const macros = macrosOf(items);
  const deviation = deviationOf(macros, dayTarget);
  return { date, macros, deviation, warn: Object.values(deviation).some((v) => Math.abs(v) > TOLERANCE) };
}

// ---------- Freestyle ----------

export type FreestyleLevel = "leicht" | "normal" | "schwer" | "frei";
export const FREESTYLE_FACTORS: Record<Exclude<FreestyleLevel, "frei">, number> = { leicht: 0.8, normal: 1, schwer: 1.3 };

/** Geschätzte kcal eines Freestyle-Tages. Ohne Eintrag gilt das Tagesziel. */
export function freestyleKcal(dayTargetKcal: number, log?: { level: FreestyleLevel; kcal?: number }): number {
  if (!log) return dayTargetKcal;
  if (log.level === "frei") return log.kcal ?? dayTargetKcal;
  return Math.round(dayTargetKcal * FREESTYLE_FACTORS[log.level]);
}
