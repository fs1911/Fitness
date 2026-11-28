import {
  isExcluded,
  macrosOf,
  type Dish,
  type DishItem,
  type DishStep,
  type Ingredient,
  type MealSlot,
  type MealTemplateItem,
  type Per100,
} from "./food";

export const TOLERANCE = 0.05;
export const MAX_ACTIVE_MINUTES = 30;
const DEFAULT_OIL_IDS = ["ing-rapsoel", "ing-olivenoel"];

export interface MealTargets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type DishDraft = Omit<Dish, "id" | "createdAt" | "updatedAt" | "favorite">;

export interface GeneratedDish {
  dish: DishDraft;
  macros: Per100;
  /** Relative Abweichung je Wert (−0,03 = 3 % unter Ziel). */
  deviation: MealTargets;
  withinTolerance: boolean;
  /** `${proteinId}|${carbId}` – für Abwechslung und Tauschen. */
  combo: string;
}

export interface GeneratorInput {
  slot: MealSlot;
  target: MealTargets;
  ingredients: Map<string, Ingredient>;
  /** Lieblingszutaten (IDs). */
  favoriteIds: string[];
  exclusions: string[];
  /** Kombinationen der letzten 7 Tage (Mehrfachnennung = mehrfach gegessen). */
  recentCombos?: string[];
  /** Beim Tauschen: diese Kombination nicht erneut vorschlagen. */
  avoidCombos?: string[];
  seed: number;
  /** Vorgekocht: Gericht muss mindestens so viele Tage im Kühlschrank halten. */
  minShelfLifeDays?: number;
  /** Vorgekocht für mehrere Tage: nur meal-prep-taugliche Gerichte (nicht „frisch besser“). */
  requireMealPrep?: boolean;
}

export class GeneratorError extends Error {}

// ---------- Hilfsfunktionen ----------

/** Deterministischer Zufallsgenerator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const roundTo = (n: number, step: number) => Math.round(n / step) * step;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function deviationOf(actual: Per100, target: MealTargets): MealTargets {
  const rel = (a: number, t: number) => (t === 0 ? 0 : (a - t) / t);
  return {
    kcal: rel(actual.kcal, target.kcal),
    protein: rel(actual.protein, target.protein),
    carbs: rel(actual.carbs, target.carbs),
    fat: rel(actual.fat, target.fat),
  };
}

export function isWithin(dev: MealTargets, tol = TOLERANCE): boolean {
  return Math.abs(dev.kcal) <= tol && Math.abs(dev.protein) <= tol && Math.abs(dev.carbs) <= tol && Math.abs(dev.fat) <= tol;
}

function score(dev: MealTargets): number {
  return Math.max(Math.abs(dev.kcal), Math.abs(dev.protein), Math.abs(dev.carbs), Math.abs(dev.fat));
}

function item(ing: Ingredient, grams: number): DishItem {
  return { ingredientId: ing.id, name: ing.name, grams, per100: ing.per100 };
}

// ---------- Mengenberechnung ----------

/**
 * Löst die Rohgewichte für Protein-, Kohlenhydrat- und Fettquelle so, dass Protein,
 * Kohlenhydrate und Fett (und damit die kcal) dem Ziel entsprechen.
 * Reicht das Fett der Zutaten bereits, wird ohne Öl auf Protein und kcal gelöst.
 */
export function solveAmounts(
  target: MealTargets,
  fixed: DishItem[],
  protein: Ingredient,
  carb: Ingredient,
  oil: Ingredient | undefined,
): { gP: number; gC: number; gO: number } {
  const f = macrosOf(fixed);
  const R = { kcal: target.kcal - f.kcal, protein: target.protein - f.protein, carbs: target.carbs - f.carbs, fat: target.fat - f.fat };
  const P = protein.per100;
  const C = carb.per100;
  const pP = P.protein / 100, pC = C.protein / 100;
  const cP = P.carbs / 100, cC = C.carbs / 100;
  const fP = P.fat / 100, fC = C.fat / 100;
  const kP = P.kcal / 100, kC = C.kcal / 100;

  let gP: number, gC: number, gO: number;
  const det = pP * cC - pC * cP;
  if (Math.abs(det) > 1e-9) {
    gP = (R.protein * cC - pC * R.carbs) / det;
    gC = (pP * R.carbs - R.protein * cP) / det;
  } else {
    gP = R.protein / Math.max(pP, 1e-6);
    gC = 0;
  }
  gO = oil ? (R.fat - fP * gP - fC * gC) / (oil.per100.fat / 100) : 0;

  if (gO < 0 || !oil) {
    // Fett ist bereits gedeckt: auf Protein und kcal lösen
    gO = 0;
    const d2 = pP * kC - pC * kP;
    if (Math.abs(d2) > 1e-9) {
      gP = (R.protein * kC - pC * R.kcal) / d2;
      gC = (pP * R.kcal - R.protein * kP) / d2;
    }
  }

  gP = roundTo(clamp(gP, protein.minG, protein.maxG), 5);
  gC = roundTo(clamp(gC, carb.minG, carb.maxG), 5);
  gO = oil ? Math.round(clamp(gO, 0, oil.maxG)) : 0;
  return { gP, gC, gO };
}

// ---------- Rezept ----------

const SEASONING: Record<string, string[]> = {
  "ing-poulet": ["Paprika edelsüss", "Knoblauch", "Zitrone", "Salz, Pfeffer"],
  "ing-truten": ["Curry", "Ingwer", "Salz, Pfeffer"],
  "ing-rindhack": ["Zwiebel", "Knoblauch", "Oregano", "Salz, Pfeffer"],
  "ing-rindgeschn": ["Rosmarin", "Knoblauch", "Salz, Pfeffer"],
  "ing-schweinsfilet": ["Senf", "Thymian", "Salz, Pfeffer"],
  "ing-kabeljau": ["Zitrone", "Dill", "Salz, Pfeffer"],
  "ing-crevetten": ["Knoblauch", "Chili", "Limette"],
  "ing-thunfisch": ["Zitrone", "Peterli", "Pfeffer"],
  "ing-eier": ["Schnittlauch", "Paprika", "Salz, Pfeffer"],
  "ing-huettenkaese": ["Schnittlauch", "Pfeffer"],
  "ing-buendnerfleisch": ["Pfeffer"],
  "ing-tofu": ["Sojasauce", "Ingwer", "Knoblauch"],
};

export function seasoningFor(proteinId: string): string[] {
  return SEASONING[proteinId] ?? ["Salz, Pfeffer", "frische Kräuter"];
}

interface Task {
  prep: { min: number; text: string } | null;
  passive: { min: number; text: string } | null;
  active: { min: number; text: string } | null;
}

function taskFor(i: DishItem, ing: Ingredient | undefined, oilGrams: number, seasoning: string[]): Task | null {
  const g = `${i.grams} g ${i.name}`;
  switch (ing?.cookMethod) {
    case "kochen":
      return {
        prep: { min: 2, text: `Wasser aufsetzen für ${g}.` },
        passive: { min: ing.cookMinutes, text: `${g} ${ing.cookMinutes} Min. kochen, abgiessen.` },
        active: null,
      };
    case "ofen":
      return {
        prep: { min: 5, text: `Ofen auf 200 °C vorheizen. ${g} waschen, würfeln, würzen.` },
        passive: { min: ing.cookMinutes, text: `${g} ca. ${ing.cookMinutes} Min. im Ofen backen.` },
        active: null,
      };
    case "daempfen":
      return {
        prep: { min: 3, text: `${g} rüsten und in Stücke schneiden.` },
        passive: { min: ing.cookMinutes, text: `${g} ${ing.cookMinutes} Min. dämpfen.` },
        active: null,
      };
    case "braten":
      return {
        prep: null,
        passive: null,
        active: {
          // Gemüse wird in derselben Pfanne mitgebraten: nur Schneiden zählt zusätzlich
          min: ing.category === "protein" ? ing.cookMinutes + 3 : 3,
          text:
            ing.category === "protein"
              ? `${g} schneiden, mit ${seasoning.slice(0, 2).join(" und ")} würzen und ${
                  oilGrams > 0 ? `in ${oilGrams} g Öl` : "in beschichteter Pfanne"
                } ca. ${ing.cookMinutes} Min. anbraten.`
              : `${g} schneiden und ${ing.cookMinutes} Min. mitbraten.`,
        },
      };
    case "roh":
      return { prep: null, passive: null, active: { min: 3, text: `${g} waschen und schneiden.` } };
    case "keine":
      return i.grams > 0 && ing.category !== "sauce"
        ? { prep: null, passive: null, active: { min: 1, text: `${g} bereitstellen.` } }
        : null;
    default:
      return null;
  }
}

/**
 * Baut einen Zeitplan: Zuerst alles mit langer passiver Garzeit aufsetzen,
 * danach die aktiven Arbeiten (Braten, Schneiden) parallel erledigen.
 */
export function buildSteps(items: DishItem[], ingredients: Map<string, Ingredient>, oilGrams: number, seasoning: string[]) {
  const tasks = items
    .map((i) => taskFor(i, ingredients.get(i.ingredientId), oilGrams, seasoning))
    .filter((t): t is Task => !!t)
    .sort((a, b) => (b.passive?.min ?? 0) - (a.passive?.min ?? 0));
  const steps: DishStep[] = [];
  let cursor = 0;
  let passiveEnd = 0;
  for (const t of tasks) {
    if (t.prep) {
      steps.push({ startMin: cursor, durationMin: t.prep.min, active: true, text: t.prep.text });
      cursor += t.prep.min;
    }
    if (t.passive) {
      steps.push({ startMin: cursor, durationMin: t.passive.min, active: false, text: t.passive.text });
      passiveEnd = Math.max(passiveEnd, cursor + t.passive.min);
    }
  }
  for (const t of tasks) {
    if (t.active) {
      steps.push({ startMin: cursor, durationMin: t.active.min, active: true, text: t.active.text });
      cursor += t.active.min;
    }
  }
  // Öl ohne Bratschritt: als Dressing bzw. zum Verfeinern verwenden
  const fries = items.some((i) => ingredients.get(i.ingredientId)?.cookMethod === "braten");
  const oil = items.find((i) => {
    const ing = ingredients.get(i.ingredientId);
    return ing?.category === "sauce" && ing.per100.fat >= 50;
  });
  if (oil && oil.grams > 0 && !fries) {
    steps.push({ startMin: cursor, durationMin: 1, active: true, text: `${oil.grams} g ${oil.name} über Gemüse und Beilage geben.` });
    cursor += 1;
  }
  const end = Math.max(cursor, passiveEnd);
  steps.push({ startMin: end, durationMin: 2, active: true, text: `Anrichten und würzen (${seasoning.join(", ")}).` });
  const activeMinutes = steps.filter((s) => s.active).reduce((s, x) => s + x.durationMin, 0);
  return { steps: steps.sort((a, b) => a.startMin - b.startMin), activeMinutes, totalMinutes: end + 2 };
}

function finishDish(
  slot: MealSlot,
  name: string,
  items: DishItem[],
  ingredients: Map<string, Ingredient>,
  seasoning: string[],
  oilGrams: number,
  source: DishDraft["source"],
): DishDraft {
  const used = items.filter((i) => i.grams > 0);
  const { steps, activeMinutes, totalMinutes } = buildSteps(used, ingredients, oilGrams, seasoning);
  const ings = used.map((i) => ingredients.get(i.ingredientId)).filter((x): x is Ingredient => !!x);
  const shelfLifeDays = Math.min(...ings.map((i) => i.shelfLifeDays));
  const freshBetter = ings.some((i) => i.freshBetter);
  return {
    slot,
    name,
    items: used,
    seasoning,
    steps,
    activeMinutes,
    totalMinutes,
    shelfLifeDays,
    freshBetter,
    mealPrepOk: !freshBetter && shelfLifeDays >= 2,
    source,
  };
}

// ---------- Generator ----------

/**
 * Erzeugt ein Gericht aus den Lieblingszutaten, das die Mahlzeitenziele trifft.
 * Ausgeschlossene Zutaten werden vor der Auswahl entfernt und am Ende erneut geprüft.
 */
export function generateDish(input: GeneratorInput): GeneratedDish {
  const rand = rng(input.seed);
  const allowed = (id: string) => {
    const ing = input.ingredients.get(id);
    return ing && !isExcluded(ing, input.exclusions) ? ing : undefined;
  };
  const favs = [...new Set(input.favoriteIds)].map(allowed).filter((x): x is Ingredient => !!x);
  const byCat = (c: Ingredient["category"]) => favs.filter((i) => i.category === c);
  // Mittag ist eine warme Hauptmahlzeit: Proteine, die gegart werden (sonst Fallback auf alle)
  const allProteins = byCat("protein");
  const cooked = allProteins.filter((i) => i.cookMethod !== "keine");
  const proteins = input.slot === "mittag" && cooked.length > 0 ? cooked : allProteins;
  const carbs = byCat("kohlenhydrat");
  const veg = byCat("gemuese");
  const sauces = byCat("sauce").filter((i) => i.per100.fat < 50);
  const oils = [...byCat("sauce").filter((i) => i.per100.fat >= 50), ...DEFAULT_OIL_IDS.map(allowed).filter((x): x is Ingredient => !!x)];
  const oil = oils[0];

  if (proteins.length === 0 || carbs.length === 0) {
    throw new GeneratorError("Die Lieblingsliste braucht mindestens eine Protein- und eine Kohlenhydratzutat.");
  }

  const recentCount = new Map<string, number>();
  for (const c of input.recentCombos ?? []) recentCount.set(c, (recentCount.get(c) ?? 0) + 1);
  const avoid = new Set(input.avoidCombos ?? []);

  const combos = shuffle(
    proteins.flatMap((p) => carbs.map((c) => ({ p, c, key: `${p.id}|${c.id}` }))),
    rand,
  );
  const preferred = combos.filter((x) => !avoid.has(x.key) && (recentCount.get(x.key) ?? 0) < 2);
  const pool = preferred.length > 0 ? preferred : combos.filter((x) => !avoid.has(x.key));
  const candidates = pool.length > 0 ? pool : combos;

  let best: GeneratedDish | null = null;
  for (const { p, c, key } of candidates) {
    const vegPick = shuffle(veg, rand).slice(0, veg.length > 1 && rand() < 0.5 ? 2 : 1);
    const vegItems = vegPick.map((v) => item(v, roundTo((v.defaultG ?? 200) * (vegPick.length > 1 ? 0.6 : 1), 10)));
    const sauce = sauces.length > 0 && rand() < 0.5 ? shuffle(sauces, rand)[0] : undefined;
    const fixed = [...vegItems, ...(sauce ? [item(sauce, sauce.defaultG ?? 50)] : [])];

    const { gP, gC, gO } = solveAmounts(input.target, fixed, p, c, oil);
    const items = [item(p, gP), item(c, gC), ...fixed, ...(oil && gO > 0 ? [item(oil, gO)] : [])];
    const macros = macrosOf(items);
    const deviation = deviationOf(macros, input.target);
    const seasoning = seasoningFor(p.id);
    const name = `${p.name} mit ${c.name}${vegPick.length ? ` und ${vegPick.map((v) => v.name).join(" und ")}` : ""}`;
    const dish = finishDish(input.slot, name, items, input.ingredients, seasoning, gO, "regel");
    const result: GeneratedDish = {
      dish,
      macros,
      deviation,
      withinTolerance: isWithin(deviation) && dish.activeMinutes <= MAX_ACTIVE_MINUTES,
      combo: key,
    };
    const prepOk =
      dish.shelfLifeDays >= (input.minShelfLifeDays ?? 0) && (!input.requireMealPrep || dish.mealPrepOk);
    if (result.withinTolerance && prepOk) return assertNoExclusions(result, input);
    // Bester Ersatz: zuerst haltbar genug, dann kleinste Abweichung
    const bestPrepOk = best ? best.dish.shelfLifeDays >= (input.minShelfLifeDays ?? 0) && (!input.requireMealPrep || best.dish.mealPrepOk) : false;
    if (!best || (prepOk && !bestPrepOk) || (prepOk === bestPrepOk && score(deviation) < score(best.deviation))) best = result;
  }
  return assertNoExclusions(best!, input);
}

/** Letzte, harte Prüfung: kein Gericht mit ausgeschlossener Zutat verlässt den Generator. */
function assertNoExclusions(r: GeneratedDish, input: Pick<GeneratorInput, "ingredients" | "exclusions">): GeneratedDish {
  for (const i of r.dish.items) {
    const ing = input.ingredients.get(i.ingredientId);
    if (!ing || isExcluded(ing, input.exclusions)) {
      throw new GeneratorError(`Ausgeschlossene Zutat im Ergebnis: ${i.name}`);
    }
  }
  return r;
}

// ---------- Vorlage (Abend) ----------

/**
 * Abend-Standardvorlage: feste Zutaten bleiben, anpassbare (z. B. Brot, Banane)
 * werden auf kcal und Kohlenhydrate gelöst.
 */
export function dishFromTemplate(
  slot: MealSlot,
  name: string,
  templateItems: MealTemplateItem[],
  target: MealTargets,
  ingredients: Map<string, Ingredient>,
  exclusions: string[],
): GeneratedDish {
  const usable = templateItems.filter((t) => {
    const ing = ingredients.get(t.ingredientId);
    return ing && !isExcluded(ing, exclusions);
  });
  const fixed = usable.filter((t) => !t.adjustable).map((t) => item(ingredients.get(t.ingredientId)!, t.grams));
  const adj = usable.filter((t) => t.adjustable).map((t) => ingredients.get(t.ingredientId)!);
  const f = macrosOf(fixed);
  const Rk = target.kcal - f.kcal;
  const Rc = target.carbs - f.carbs;
  const grams = new Map<string, number>(usable.filter((t) => t.adjustable).map((t) => [t.ingredientId, t.grams]));

  if (adj.length >= 2) {
    const [a, b] = adj;
    const det = (a.per100.kcal * b.per100.carbs - b.per100.kcal * a.per100.carbs) / 10000;
    if (Math.abs(det) > 1e-9) {
      const ga = ((Rk * b.per100.carbs) / 100 - (b.per100.kcal / 100) * Rc) / det;
      const gb = ((a.per100.kcal / 100) * Rc - (a.per100.carbs / 100) * Rk) / det;
      if (ga >= a.minG && gb >= b.minG && ga <= a.maxG && gb <= b.maxG) {
        grams.set(a.id, roundTo(ga, 10));
        grams.set(b.id, roundTo(gb, 10));
      } else {
        const rest = Rk - (b.per100.kcal * (grams.get(b.id) ?? 0)) / 100;
        grams.set(a.id, roundTo(clamp((rest / a.per100.kcal) * 100, a.minG, a.maxG), 10));
      }
    }
  } else if (adj.length === 1) {
    const [a] = adj;
    grams.set(a.id, roundTo(clamp((Rk / a.per100.kcal) * 100, a.minG, a.maxG), 10));
  }

  const items = usable.map((t) => item(ingredients.get(t.ingredientId)!, t.adjustable ? grams.get(t.ingredientId)! : t.grams));
  const macros = macrosOf(items);
  const deviation = deviationOf(macros, target);
  const proteinId = usable.find((t) => ingredients.get(t.ingredientId)?.category === "protein")?.ingredientId ?? "";
  const dish = finishDish(slot, name, items, ingredients, seasoningFor(proteinId), 0, "vorlage");
  return assertNoExclusions(
    { dish, macros, deviation, withinTolerance: isWithin(deviation), combo: `vorlage|${name}` },
    { ingredients, exclusions },
  );
}

// ---------- Portion ----------

/** Skaliert ein Gericht (z. B. 0,8–1,2) – Rohgewichte gerundet, Makros neu berechnet. */
export function scaleItems(items: DishItem[], factor: number): DishItem[] {
  return items.map((i) => ({ ...i, grams: Math.max(0, Math.round((i.grams * factor) / 5) * 5) }));
}
