/**
 * Ernährung: Zutaten, Vorlieben, Ausschlüsse, Gerichte.
 * Alle Nährwerte pro 100 g Rohgewicht.
 */

export const FOOD_CATEGORIES = ["protein", "kohlenhydrat", "gemuese", "sauce", "sonstiges"] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];
export const FOOD_CATEGORY_LABELS: Record<FoodCategory, string> = {
  protein: "Protein",
  kohlenhydrat: "Kohlenhydrat",
  gemuese: "Gemüse",
  sauce: "Sauce / Gewürz / Öl",
  sonstiges: "Frucht / Sonstiges",
};

export const DEPARTMENTS = [
  "Fleisch & Fisch",
  "Milchprodukte & Eier",
  "Gemüse & Früchte",
  "Brot & Backwaren",
  "Reis, Teigwaren & Getreide",
  "Saucen, Öle & Gewürze",
  "Konserven",
  "Tiefkühl",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

export type CookMethod = "braten" | "kochen" | "ofen" | "daempfen" | "roh" | "keine";

export interface Per100 {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface Ingredient {
  id: string;
  name: string;
  /** Weitere Bezeichnungen (für Suche und Ausschlussprüfung). */
  aliases: string[];
  category: FoodCategory;
  per100: Per100;
  /** Übliche Packungsgrösse in g. */
  packSizeG?: number;
  department: Department;
  /** Haltbarkeit gekocht im Kühlschrank (Tage). */
  shelfLifeDays: number;
  /** Frisch zubereitet deutlich besser. */
  freshBetter: boolean;
  cookMethod: CookMethod;
  cookMinutes: number;
  /** Portionsgrenzen pro Mahlzeit (Rohgewicht). */
  minG: number;
  maxG: number;
  /** Standardmenge für Gemüse/Saucen, die nicht gerechnet werden. */
  defaultG?: number;
  source: "generic" | "own";
  isSeed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FoodPref {
  id: string;
  kind: "ingredient" | "dish";
  ingredientId?: string;
  /** Lieblingsgericht: Name und Zutaten (IDs). */
  dishName?: string;
  dishIngredientIds?: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Exclusion {
  id: string;
  term: string;
  createdAt: string;
}

export type MealSlot = "mittag" | "abend";

export interface DishItem {
  ingredientId: string;
  name: string;
  grams: number;
  /** Nährwerte zum Zeitpunkt der Erstellung (deterministische Makros). */
  per100: Per100;
}

export interface DishStep {
  /** Start in Minuten ab Beginn. */
  startMin: number;
  durationMin: number;
  active: boolean;
  text: string;
}

export interface Dish {
  id: string;
  slot: MealSlot;
  name: string;
  items: DishItem[];
  seasoning: string[];
  steps: DishStep[];
  activeMinutes: number;
  totalMinutes: number;
  shelfLifeDays: number;
  mealPrepOk: boolean;
  freshBetter: boolean;
  source: "regel" | "vorlage" | "ki";
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MealPlanEntry {
  /** `${date}|${slot}` */
  id: string;
  date: string;
  slot: MealSlot;
  dishId: string;
  locked: boolean;
  portionFactor: number;
  updatedAt: string;
}

export interface MealTemplateItem {
  ingredientId: string;
  grams: number;
  adjustable: boolean;
}

export interface MealTemplate {
  id: "abend-standard";
  slot: MealSlot;
  name: string;
  items: MealTemplateItem[];
  updatedAt: string;
}

export function macrosOf(items: Pick<DishItem, "grams" | "per100">[]): Per100 {
  const sum = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const i of items) {
    const f = i.grams / 100;
    sum.kcal += i.per100.kcal * f;
    sum.protein += i.per100.protein * f;
    sum.carbs += i.per100.carbs * f;
    sum.fat += i.per100.fat * f;
  }
  return {
    kcal: Math.round(sum.kcal),
    protein: Math.round(sum.protein),
    carbs: Math.round(sum.carbs),
    fat: Math.round(sum.fat),
  };
}

// ---------- Ausschlüsse ----------

export const DEFAULT_EXCLUSIONS = [
  "Zucchetti",
  "Aubergine",
  "Champignons",
  "Magerquark",
  "Nüsse",
  "Skyr",
  "Haferflocken",
  "Porridge",
  "Lachs",
];

/** Synonyme, damit z. B. „Nüsse“ auch Mandeln oder Haselnüsse ausschliesst. */
const EXCLUSION_SYNONYMS: Record<string, string[]> = {
  nusse: ["nuss", "nusse", "mandel", "cashew", "pistazie", "pekan", "macadamia", "erdnuss", "baumnuss", "haselnuss", "walnuss"],
  zucchetti: ["zucchetti", "zucchini"],
  aubergine: ["aubergine", "melanzane"],
  champignons: ["champignon", "pilz"],
  haferflocken: ["haferflocke"],
  porridge: ["porridge", "haferbrei"],
  magerquark: ["magerquark", "mager quark"],
};

export function normalizeFoodText(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function termVariants(term: string): string[] {
  const n = normalizeFoodText(term);
  return [n, ...(EXCLUSION_SYNONYMS[n] ?? [])];
}

/** Liefert den Ausschlussbegriff, der auf einen Text zutrifft, sonst null. */
export function matchExclusion(text: string, exclusionTerms: string[]): string | null {
  const t = normalizeFoodText(text);
  for (const term of exclusionTerms) {
    if (termVariants(term).some((v) => v && t.includes(v))) return term;
  }
  return null;
}

export function isExcluded(ing: Pick<Ingredient, "name" | "aliases">, exclusionTerms: string[]): boolean {
  return [ing.name, ...ing.aliases].some((t) => matchExclusion(t, exclusionTerms) !== null);
}

// ---------- Meal-Prep ----------

export interface PrepProgress {
  /** `${cookDate}` */
  id: string;
  doneSteps: number[];
  updatedAt: string;
}

export interface ShoppingCheck {
  /** Wochenstart (Sonntag) */
  id: string;
  /** Abgehakte Zutaten (bereits vorrätig oder gekauft). */
  checked: string[];
  updatedAt: string;
}

export interface FreestyleLog {
  /** Datum yyyy-mm-dd */
  id: string;
  level: "leicht" | "normal" | "schwer" | "frei";
  kcal?: number;
  note?: string;
  updatedAt: string;
}

// ---------- Körper & Anpassung ----------

export interface WeightLog {
  /** Datum yyyy-mm-dd (ein Eintrag pro Morgen) */
  id: string;
  kg: number;
  updatedAt: string;
}

export interface Measurement {
  /** Datum yyyy-mm-dd */
  id: string;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  updatedAt: string;
}

export interface ProgressPhoto {
  id: string;
  date: string;
  mimeType: string;
  data: ArrayBuffer;
  createdAt: string;
}

export interface CalorieAdjustment {
  id: string;
  date: string;
  deltaKcal: number;
  /** Konkrete Umsetzung, z. B. „−50 g Reis (roh) pro Tag“. */
  description: string;
  weeklyChangeKg: number;
  status: "accepted" | "rejected";
  createdAt: string;
}

/** Stabile IDs (gleich auf allen Geräten), damit der Sync gleiche Einträge zusammenführt. */
export function exclusionId(term: string): string {
  return `excl-${term.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")}`;
}
export function ingredientPrefId(ingredientId: string): string {
  return `pref-${ingredientId}`;
}
