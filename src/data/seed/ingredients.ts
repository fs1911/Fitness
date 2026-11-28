import type { CookMethod, Department, FoodCategory, Per100 } from "@/domain/food";

/**
 * Generische Richtwerte pro 100 g Rohgewicht (gerundet, angelehnt an übliche Werte
 * der Schweizer Nährwertdatenbank). Keine produktspezifischen Migros-/Coop-Angaben –
 * eigene Produkte lassen sich mit Etikettwerten ergänzen.
 */
export interface SeedIngredient {
  id: string;
  name: string;
  aliases?: string[];
  category: FoodCategory;
  per100: Per100;
  packSizeG?: number;
  department: Department;
  shelfLifeDays: number;
  freshBetter?: boolean;
  cookMethod: CookMethod;
  cookMinutes: number;
  minG: number;
  maxG: number;
  defaultG?: number;
}

const p = (kcal: number, protein: number, carbs: number, fat: number): Per100 => ({ kcal, protein, carbs, fat });

export const SEED_INGREDIENTS: SeedIngredient[] = [
  // Protein
  { id: "ing-poulet", name: "Pouletbrust", aliases: ["Poulet", "Hähnchenbrust"], category: "protein", per100: p(106, 23.5, 0, 1.4), packSizeG: 500, department: "Fleisch & Fisch", shelfLifeDays: 4, cookMethod: "braten", cookMinutes: 10, minG: 100, maxG: 450 },
  { id: "ing-truten", name: "Trutenbrust", aliases: ["Truthahn", "Pute"], category: "protein", per100: p(107, 24, 0, 1), packSizeG: 500, department: "Fleisch & Fisch", shelfLifeDays: 4, cookMethod: "braten", cookMinutes: 10, minG: 100, maxG: 450 },
  { id: "ing-rindhack", name: "Rindshackfleisch mager", aliases: ["Hackfleisch", "Rind"], category: "protein", per100: p(160, 21, 0, 8.5), packSizeG: 500, department: "Fleisch & Fisch", shelfLifeDays: 3, cookMethod: "braten", cookMinutes: 8, minG: 100, maxG: 350 },
  { id: "ing-rindgeschn", name: "Rindsgeschnetzeltes", aliases: ["Rind"], category: "protein", per100: p(117, 22, 0, 3.3), packSizeG: 400, department: "Fleisch & Fisch", shelfLifeDays: 3, cookMethod: "braten", cookMinutes: 6, minG: 100, maxG: 400 },
  { id: "ing-schweinsfilet", name: "Schweinsfilet", aliases: ["Schwein"], category: "protein", per100: p(112, 21.5, 0, 2.8), packSizeG: 400, department: "Fleisch & Fisch", shelfLifeDays: 3, cookMethod: "braten", cookMinutes: 10, minG: 100, maxG: 400 },
  { id: "ing-kabeljau", name: "Kabeljaufilet", aliases: ["Dorsch", "Fisch"], category: "protein", per100: p(77, 18, 0, 0.6), packSizeG: 400, department: "Tiefkühl", shelfLifeDays: 2, freshBetter: true, cookMethod: "braten", cookMinutes: 8, minG: 120, maxG: 500 },
  { id: "ing-crevetten", name: "Crevetten", aliases: ["Garnelen", "Shrimps"], category: "protein", per100: p(70, 16, 0, 0.8), packSizeG: 400, department: "Tiefkühl", shelfLifeDays: 2, freshBetter: true, cookMethod: "braten", cookMinutes: 5, minG: 120, maxG: 500 },
  { id: "ing-thunfisch", name: "Thunfisch im eigenen Saft", aliases: ["Thon"], category: "protein", per100: p(116, 26, 0, 1), packSizeG: 150, department: "Konserven", shelfLifeDays: 2, cookMethod: "keine", cookMinutes: 0, minG: 100, maxG: 300 },
  { id: "ing-eier", name: "Eier", aliases: ["Ei"], category: "protein", per100: p(143, 12.6, 0.7, 9.9), packSizeG: 360, department: "Milchprodukte & Eier", shelfLifeDays: 3, cookMethod: "kochen", cookMinutes: 9, minG: 60, maxG: 300 },
  { id: "ing-huettenkaese", name: "Hüttenkäse", aliases: ["Cottage Cheese", "Hüttenkäse nature"], category: "protein", per100: p(98, 12.5, 2.6, 4.3), packSizeG: 200, department: "Milchprodukte & Eier", shelfLifeDays: 3, cookMethod: "keine", cookMinutes: 0, minG: 100, maxG: 600 },
  { id: "ing-buendnerfleisch", name: "Bündnerfleisch", aliases: ["Trockenfleisch"], category: "protein", per100: p(160, 36, 0.5, 1.5), packSizeG: 100, department: "Fleisch & Fisch", shelfLifeDays: 3, cookMethod: "keine", cookMinutes: 0, minG: 40, maxG: 200 },
  { id: "ing-tofu", name: "Tofu nature", aliases: ["Tofu"], category: "protein", per100: p(120, 13, 1.5, 7), packSizeG: 250, department: "Milchprodukte & Eier", shelfLifeDays: 4, cookMethod: "braten", cookMinutes: 8, minG: 100, maxG: 400 },
  // Kohlenhydrate (roh)
  { id: "ing-reis", name: "Reis", aliases: ["Parboiled-Reis", "Langkornreis"], category: "kohlenhydrat", per100: p(352, 7, 78, 0.6), packSizeG: 1000, department: "Reis, Teigwaren & Getreide", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 18, minG: 40, maxG: 320 },
  { id: "ing-basmati", name: "Basmatireis", aliases: ["Reis"], category: "kohlenhydrat", per100: p(350, 8, 77, 0.6), packSizeG: 1000, department: "Reis, Teigwaren & Getreide", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 12, minG: 40, maxG: 320 },
  { id: "ing-kartoffeln", name: "Kartoffeln", aliases: ["Härdöpfel"], category: "kohlenhydrat", per100: p(77, 2, 17, 0.1), packSizeG: 2500, department: "Gemüse & Früchte", shelfLifeDays: 4, cookMethod: "ofen", cookMinutes: 30, minG: 150, maxG: 1300 },
  { id: "ing-suesskartoffeln", name: "Süsskartoffeln", category: "kohlenhydrat", per100: p(86, 1.6, 20, 0.1), packSizeG: 1000, department: "Gemüse & Früchte", shelfLifeDays: 4, cookMethod: "ofen", cookMinutes: 30, minG: 150, maxG: 1200 },
  { id: "ing-vk-teigwaren", name: "Vollkornteigwaren", aliases: ["Vollkornpasta", "Teigwaren"], category: "kohlenhydrat", per100: p(350, 13, 66, 2.5), packSizeG: 500, department: "Reis, Teigwaren & Getreide", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 11, minG: 50, maxG: 320 },
  { id: "ing-teigwaren", name: "Teigwaren", aliases: ["Pasta", "Spaghetti"], category: "kohlenhydrat", per100: p(360, 12.5, 72, 1.5), packSizeG: 500, department: "Reis, Teigwaren & Getreide", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 10, minG: 50, maxG: 250 },
  { id: "ing-couscous", name: "Couscous", category: "kohlenhydrat", per100: p(355, 12, 72, 1.5), packSizeG: 500, department: "Reis, Teigwaren & Getreide", shelfLifeDays: 3, cookMethod: "kochen", cookMinutes: 5, minG: 50, maxG: 250 },
  { id: "ing-bulgur", name: "Bulgur", category: "kohlenhydrat", per100: p(345, 12, 69, 1.5), packSizeG: 500, department: "Reis, Teigwaren & Getreide", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 12, minG: 50, maxG: 250 },
  { id: "ing-quinoa", name: "Quinoa", category: "kohlenhydrat", per100: p(368, 14, 64, 6), packSizeG: 500, department: "Reis, Teigwaren & Getreide", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 15, minG: 50, maxG: 250 },
  { id: "ing-vollkornbrot", name: "Vollkornbrot", aliases: ["Brot"], category: "kohlenhydrat", per100: p(230, 8.5, 41, 2.5), packSizeG: 500, department: "Brot & Backwaren", shelfLifeDays: 3, cookMethod: "keine", cookMinutes: 0, minG: 50, maxG: 300 },
  { id: "ing-wraps", name: "Weizen-Tortillas", aliases: ["Wraps"], category: "kohlenhydrat", per100: p(300, 8.5, 50, 7), packSizeG: 370, department: "Brot & Backwaren", shelfLifeDays: 2, freshBetter: true, cookMethod: "keine", cookMinutes: 0, minG: 60, maxG: 250 },
  // Gemüse
  { id: "ing-brokkoli", name: "Brokkoli", category: "gemuese", per100: p(34, 3, 4, 0.4), packSizeG: 500, department: "Gemüse & Früchte", shelfLifeDays: 4, cookMethod: "daempfen", cookMinutes: 6, minG: 100, maxG: 400, defaultG: 250 },
  { id: "ing-blumenkohl", name: "Blumenkohl", category: "gemuese", per100: p(25, 2, 3, 0.3), packSizeG: 800, department: "Gemüse & Früchte", shelfLifeDays: 4, cookMethod: "daempfen", cookMinutes: 8, minG: 100, maxG: 400, defaultG: 250 },
  { id: "ing-peperoni", name: "Peperoni", aliases: ["Paprika"], category: "gemuese", per100: p(30, 1, 5, 0.3), packSizeG: 500, department: "Gemüse & Früchte", shelfLifeDays: 4, cookMethod: "braten", cookMinutes: 6, minG: 80, maxG: 300, defaultG: 150 },
  { id: "ing-rueebli", name: "Rüebli", aliases: ["Karotten"], category: "gemuese", per100: p(41, 0.9, 9, 0.2), packSizeG: 1000, department: "Gemüse & Früchte", shelfLifeDays: 5, cookMethod: "daempfen", cookMinutes: 10, minG: 80, maxG: 300, defaultG: 150 },
  { id: "ing-bohnen", name: "Grüne Bohnen", aliases: ["Bohnen"], category: "gemuese", per100: p(31, 1.8, 5, 0.2), packSizeG: 750, department: "Tiefkühl", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 10, minG: 100, maxG: 400, defaultG: 250 },
  { id: "ing-erbsen", name: "Erbsen", category: "gemuese", per100: p(80, 5.4, 12, 0.4), packSizeG: 750, department: "Tiefkühl", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 5, minG: 50, maxG: 250, defaultG: 120 },
  { id: "ing-spinat", name: "Blattspinat", aliases: ["Spinat"], category: "gemuese", per100: p(23, 2.9, 1, 0.4), packSizeG: 600, department: "Tiefkühl", shelfLifeDays: 2, cookMethod: "daempfen", cookMinutes: 5, minG: 100, maxG: 400, defaultG: 200 },
  { id: "ing-lauch", name: "Lauch", category: "gemuese", per100: p(31, 1.5, 5, 0.3), packSizeG: 500, department: "Gemüse & Früchte", shelfLifeDays: 4, cookMethod: "braten", cookMinutes: 6, minG: 80, maxG: 300, defaultG: 150 },
  { id: "ing-zwiebel", name: "Zwiebel", category: "gemuese", per100: p(40, 1.1, 8, 0.1), packSizeG: 1000, department: "Gemüse & Früchte", shelfLifeDays: 4, cookMethod: "braten", cookMinutes: 5, minG: 30, maxG: 150, defaultG: 60 },
  { id: "ing-gurke", name: "Gurke", category: "gemuese", per100: p(15, 0.6, 2.2, 0.1), packSizeG: 400, department: "Gemüse & Früchte", shelfLifeDays: 2, freshBetter: true, cookMethod: "roh", cookMinutes: 0, minG: 80, maxG: 400, defaultG: 200 },
  { id: "ing-cherrytomaten", name: "Cherrytomaten", aliases: ["Tomaten"], category: "gemuese", per100: p(20, 0.9, 3, 0.3), packSizeG: 250, department: "Gemüse & Früchte", shelfLifeDays: 2, freshBetter: true, cookMethod: "roh", cookMinutes: 0, minG: 80, maxG: 300, defaultG: 150 },
  // Saucen, Öle, Gewürze
  { id: "ing-rapsoel", name: "Rapsöl", aliases: ["Öl"], category: "sauce", per100: p(884, 0, 0, 100), packSizeG: 1000, department: "Saucen, Öle & Gewürze", shelfLifeDays: 30, cookMethod: "keine", cookMinutes: 0, minG: 0, maxG: 40, defaultG: 10 },
  { id: "ing-olivenoel", name: "Olivenöl", aliases: ["Öl"], category: "sauce", per100: p(884, 0, 0, 100), packSizeG: 500, department: "Saucen, Öle & Gewürze", shelfLifeDays: 30, cookMethod: "keine", cookMinutes: 0, minG: 0, maxG: 40, defaultG: 10 },
  { id: "ing-sojasauce", name: "Sojasauce", category: "sauce", per100: p(55, 8, 5, 0), packSizeG: 250, department: "Saucen, Öle & Gewürze", shelfLifeDays: 30, cookMethod: "keine", cookMinutes: 0, minG: 0, maxG: 40, defaultG: 15 },
  { id: "ing-passata", name: "Passierte Tomaten", aliases: ["Passata", "Tomatensauce"], category: "sauce", per100: p(33, 1.3, 5, 0.2), packSizeG: 500, department: "Konserven", shelfLifeDays: 4, cookMethod: "kochen", cookMinutes: 10, minG: 0, maxG: 300, defaultG: 150 },
  { id: "ing-joghurt", name: "Joghurt nature", aliases: ["Jogurt"], category: "sauce", per100: p(65, 3.6, 4.5, 3.5), packSizeG: 500, department: "Milchprodukte & Eier", shelfLifeDays: 4, cookMethod: "keine", cookMinutes: 0, minG: 0, maxG: 200, defaultG: 80 },
  { id: "ing-honig", name: "Honig", category: "sauce", per100: p(304, 0.3, 82, 0), packSizeG: 500, department: "Saucen, Öle & Gewürze", shelfLifeDays: 365, cookMethod: "keine", cookMinutes: 0, minG: 0, maxG: 40, defaultG: 20 },
  // Frucht / Sonstiges
  { id: "ing-banane", name: "Banane", category: "sonstiges", per100: p(93, 1.2, 20, 0.2), packSizeG: 1000, department: "Gemüse & Früchte", shelfLifeDays: 3, cookMethod: "roh", cookMinutes: 0, minG: 0, maxG: 300, defaultG: 120 },
  { id: "ing-apfel", name: "Apfel", category: "sonstiges", per100: p(54, 0.3, 12, 0.2), packSizeG: 1000, department: "Gemüse & Früchte", shelfLifeDays: 5, cookMethod: "roh", cookMinutes: 0, minG: 0, maxG: 300, defaultG: 150 },
];

/** Start-Lieblingsliste (Beispiele aus der Vorgabe), editierbar. */
export const SEED_FAVORITE_INGREDIENTS = [
  "ing-poulet",
  "ing-reis",
  "ing-brokkoli",
  "ing-huettenkaese",
  "ing-buendnerfleisch",
  "ing-kartoffeln",
];

/** Abend-Standardvorlage: Brot und Banane sind anpassbar, Rest fix. */
export const SEED_EVENING_TEMPLATE = [
  { ingredientId: "ing-huettenkaese", grams: 500, adjustable: false },
  { ingredientId: "ing-buendnerfleisch", grams: 100, adjustable: false },
  { ingredientId: "ing-vollkornbrot", grams: 150, adjustable: true },
  { ingredientId: "ing-gurke", grams: 200, adjustable: false },
  { ingredientId: "ing-cherrytomaten", grams: 150, adjustable: false },
  { ingredientId: "ing-banane", grams: 120, adjustable: true },
  { ingredientId: "ing-honig", grams: 20, adjustable: false },
];
