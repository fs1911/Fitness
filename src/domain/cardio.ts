import { z } from "zod";

export const CARDIO_SOURCES = ["foto", "datei", "garmin", "manuell"] as const;
export type CardioSource = (typeof CARDIO_SOURCES)[number];
export const CARDIO_SOURCE_LABELS: Record<CardioSource, string> = {
  foto: "Foto",
  datei: "Datei",
  garmin: "Garmin",
  manuell: "Manuell",
};

export const CARDIO_TYPES = ["laufband", "crosstrainer", "ergometer", "rudergeraet", "gehen", "laufen", "velo", "andere"] as const;
export type CardioType = (typeof CARDIO_TYPES)[number];
export const CARDIO_TYPE_LABELS: Record<CardioType, string> = {
  laufband: "Laufband",
  crosstrainer: "Crosstrainer",
  ergometer: "Ergometer",
  rudergeraet: "Rudergerät",
  gehen: "Gehen",
  laufen: "Laufen",
  velo: "Velo",
  andere: "Andere",
};

export interface CardioSession {
  id: string;
  /** ISO-Zeitpunkt des Starts. */
  startedAt: string;
  source: CardioSource;
  type: CardioType;
  durationMin: number;
  distanceKm?: number;
  kcal?: number;
  avgHr?: number;
  maxHr?: number;
  inclinePct?: number;
  resistance?: number;
  speedKmh?: number;
  note?: string;
  /** Rohdaten-Referenz, z. B. Dateiname oder Garmin-Aktivitäts-ID. */
  rawRef?: string;
  createdAt: string;
  updatedAt: string;
}

export type CardioInput = Omit<CardioSession, "id" | "createdAt" | "updatedAt">;

export interface DailyMetric {
  /** Datum yyyy-mm-dd */
  id: string;
  steps?: number;
  restingHr?: number;
  sleepMin?: number;
  source: CardioSource;
  updatedAt: string;
}

/** Plausibilitätsgrenzen (gelten für alle Quellen). */
export const LIMITS = {
  durationMin: [1, 300],
  distanceKm: [0, 100],
  kcal: [0, 5000],
  hr: [40, 220],
  inclinePct: [-5, 40],
  resistance: [0, 100],
  speedKmh: [0, 40],
  steps: [0, 100000],
  restingHr: [30, 120],
} as const;

const range = (key: keyof typeof LIMITS, label: string) =>
  z.number().finite().min(LIMITS[key][0], `${label}: mindestens ${LIMITS[key][0]}`).max(LIMITS[key][1], `${label}: höchstens ${LIMITS[key][1]}`);

export const cardioInputSchema = z.object({
  startedAt: z.string().min(1).refine((s) => !Number.isNaN(new Date(s).getTime()), "Ungültiger Zeitpunkt"),
  source: z.enum(CARDIO_SOURCES),
  type: z.enum(CARDIO_TYPES),
  durationMin: range("durationMin", "Dauer (Min.)"),
  distanceKm: range("distanceKm", "Distanz (km)").optional(),
  kcal: range("kcal", "kcal").optional(),
  avgHr: range("hr", "Durchschnittspuls").optional(),
  maxHr: range("hr", "Maximalpuls").optional(),
  inclinePct: range("inclinePct", "Steigung (%)").optional(),
  resistance: range("resistance", "Widerstand").optional(),
  speedKmh: range("speedKmh", "Geschwindigkeit (km/h)").optional(),
  note: z.string().max(500).optional(),
  rawRef: z.string().max(300).optional(),
});

// ---------- Foto-Erkennung ----------

/**
 * Antwortschema des Vision-Modells: Einheiten fest im Feldnamen,
 * fehlende oder unsichere Werte als null – nie geraten.
 */
export const photoResultSchema = z.object({
  device_type: z.enum(["laufband", "crosstrainer", "ergometer", "rudergeraet", "unbekannt"]).nullable(),
  duration_min: z.number().nullable(),
  distance_km: z.number().nullable(),
  kcal: z.number().nullable(),
  avg_hr_bpm: z.number().nullable(),
  incline_pct: z.number().nullable(),
  resistance_level: z.number().nullable(),
  speed_kmh: z.number().nullable(),
  /** Felder, die das Modell als unsicher gelesen meldet. */
  uncertain_fields: z.array(z.string()).default([]),
});
export type PhotoResult = z.infer<typeof photoResultSchema>;

export interface PhotoParseResult {
  values: Partial<Pick<CardioInput, "type" | "durationMin" | "distanceKm" | "kcal" | "avgHr" | "inclinePct" | "resistance" | "speedKmh">>;
  /** Felder mit Hinweis „bitte prüfen“ (unsicher oder unplausibel verworfen). */
  uncertain: string[];
  /** Felder, die wegen fehlender Plausibilität geleert wurden. */
  rejected: string[];
}

/**
 * Prüft die Modellantwort strikt. Ungültiges JSON oder Schemafehler → alle Felder leer.
 * Unplausible Werte werden verworfen (leeres Feld statt geratener Zahl).
 */
export function parsePhotoResult(raw: unknown): PhotoParseResult {
  let obj = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { values: {}, uncertain: [], rejected: ["antwort"] };
    }
  }
  const parsed = photoResultSchema.safeParse(obj);
  if (!parsed.success) return { values: {}, uncertain: [], rejected: ["antwort"] };
  const r = parsed.data;
  const values: PhotoParseResult["values"] = {};
  const rejected: string[] = [];
  const take = (field: string, v: number | null, key: keyof typeof LIMITS, set: (n: number) => void) => {
    if (v === null) return;
    const [min, max] = LIMITS[key];
    if (Number.isFinite(v) && v >= min && v <= max) set(Math.round(v * 10) / 10);
    else rejected.push(field);
  };
  take("duration_min", r.duration_min, "durationMin", (n) => (values.durationMin = n));
  take("distance_km", r.distance_km, "distanceKm", (n) => (values.distanceKm = n));
  take("kcal", r.kcal, "kcal", (n) => (values.kcal = Math.round(n)));
  take("avg_hr_bpm", r.avg_hr_bpm, "hr", (n) => (values.avgHr = Math.round(n)));
  take("incline_pct", r.incline_pct, "inclinePct", (n) => (values.inclinePct = n));
  take("resistance_level", r.resistance_level, "resistance", (n) => (values.resistance = n));
  take("speed_kmh", r.speed_kmh, "speedKmh", (n) => (values.speedKmh = n));
  if (r.device_type && r.device_type !== "unbekannt") values.type = r.device_type;
  return { values, uncertain: [...new Set([...r.uncertain_fields, ...rejected])], rejected };
}

// ---------- Zone 2 ----------

export const DEFAULT_ZONE2 = { lowPct: 60, highPct: 70 };

export function maxHrEstimate(age: number): number {
  return 220 - age;
}

export function zone2Bounds(age: number, lowPct = DEFAULT_ZONE2.lowPct, highPct = DEFAULT_ZONE2.highPct) {
  const max = maxHrEstimate(age);
  return { maxHr: max, low: Math.round((max * lowPct) / 100), high: Math.round((max * highPct) / 100) };
}

/** Zone-2-Richtwert: Durchschnittspuls innerhalb der Grenzen. Ohne Puls: unbekannt (null). */
export function isZone2(avgHr: number | undefined, bounds: { low: number; high: number }): boolean | null {
  if (avgHr === undefined) return null;
  return avgHr >= bounds.low && avgHr <= bounds.high;
}

// ---------- Duplikate ----------

/** Gleiche Aktivität: Start ±2 Min. und ähnliche Dauer (±max(2 Min., 10 %)). */
export function isDuplicate(a: Pick<CardioInput, "startedAt" | "durationMin">, b: Pick<CardioInput, "startedAt" | "durationMin">): boolean {
  const dt = Math.abs(new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime());
  if (dt > 2 * 60_000) return false;
  const tol = Math.max(2, Math.max(a.durationMin, b.durationMin) * 0.1);
  return Math.abs(a.durationMin - b.durationMin) <= tol;
}

/** Zusammenführen: vorhandene Werte bleiben, fehlende werden ergänzt; Rohdaten-Referenzen kombiniert. */
export function mergeCardio<T extends CardioInput>(existing: T, incoming: CardioInput): T {
  const out = { ...existing } as T;
  const keys = ["distanceKm", "kcal", "avgHr", "maxHr", "inclinePct", "resistance", "speedKmh"] as const;
  for (const k of keys) if (out[k] === undefined && incoming[k] !== undefined) out[k] = incoming[k];
  if (out.type === "andere" && incoming.type !== "andere") out.type = incoming.type;
  if (incoming.rawRef && incoming.rawRef !== existing.rawRef) {
    out.rawRef = [existing.rawRef, incoming.rawRef].filter(Boolean).join(" + ");
  }
  return out;
}

// ---------- Wochenübersicht ----------

export interface CardioWeek {
  zone2Sessions: number;
  zone2Target: number;
  totalMinutes: number;
  sessions: number;
  avgSteps: number | null;
  stepDays: number;
  restingHrAvg: number | null;
  restingHrPrevAvg: number | null;
  /** Nur Information – verändert das Essensziel nicht. */
  kcal: number;
}

/**
 * Wochenübersicht: Zone-2-Einheiten (Ziel 3 à 30–45 Min.), Gesamtminuten, Schritte
 * (Ziel 8'000–10'000), Ruhepuls-Schnitt im Vergleich zur Vorwoche.
 */
export function cardioWeek(
  sessions: Pick<CardioSession, "startedAt" | "durationMin" | "avgHr" | "kcal">[],
  metrics: Pick<DailyMetric, "id" | "steps" | "restingHr">[],
  weekStart: Date,
  bounds: { low: number; high: number },
): CardioWeek {
  const end = new Date(weekStart);
  end.setDate(end.getDate() + 7);
  const prevStart = new Date(weekStart);
  prevStart.setDate(prevStart.getDate() - 7);
  const inWeek = sessions.filter((s) => {
    const t = new Date(s.startedAt);
    return t >= weekStart && t < end;
  });
  const dayIn = (id: string, from: Date, to: Date) => {
    const [y, m, d] = id.split("-").map(Number);
    const t = new Date(y, m - 1, d);
    return t >= from && t < to;
  };
  const stepDays = metrics.filter((m) => m.steps !== undefined && dayIn(m.id, weekStart, end));
  const rhNow = metrics.filter((m) => m.restingHr !== undefined && dayIn(m.id, weekStart, end));
  const rhPrev = metrics.filter((m) => m.restingHr !== undefined && dayIn(m.id, prevStart, weekStart));
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return {
    zone2Sessions: inWeek.filter((s) => s.durationMin >= 30 && isZone2(s.avgHr, bounds) === true).length,
    zone2Target: 3,
    totalMinutes: Math.round(inWeek.reduce((a, s) => a + s.durationMin, 0)),
    sessions: inWeek.length,
    avgSteps: avg(stepDays.map((m) => m.steps!)),
    stepDays: stepDays.length,
    restingHrAvg: avg(rhNow.map((m) => m.restingHr!)),
    restingHrPrevAvg: avg(rhPrev.map((m) => m.restingHr!)),
    kcal: inWeek.reduce((a, s) => a + (s.kcal ?? 0), 0),
  };
}
