import { z } from "zod";
import { type CardioInput, type CardioType, cardioInputSchema } from "./cardio";

/**
 * Antwort der Edge Function `garmin-personal` (Rohfelder der Garmin Connect Personal API,
 * serverseitig auf wenige Felder reduziert) → App-Datensätze. Unbekannte oder unplausible
 * Werte werden verworfen statt geraten; das Ergebnis wird vor dem Speichern bestätigt.
 */

const num = z.number().finite().optional().nullable();
const activitySchema = z
  .object({
    activityId: z.union([z.number(), z.string()]),
    startTimeGMT: z.string().optional().nullable(),
    beginTimestamp: num,
    duration: num,
    elapsedDuration: num,
    distance: num,
    calories: num,
    averageHR: num,
    maxHR: num,
    activityType: z.object({ typeKey: z.string() }).optional().nullable(),
  })
  .passthrough();

export const garminResponseSchema = z.object({
  activities: z.array(z.unknown()).default([]),
  steps: z.array(z.object({ calendarDate: z.string(), totalSteps: num }).passthrough()).default([]),
  resting: z.array(z.object({ calendarDate: z.string(), restingHeartRate: num })).default([]),
});

/** Garmin-Aktivitätstyp → App-Typ. Krafttraining und Ähnliches wird nicht als Cardio übernommen. */
export function mapGarminType(typeKey: string | undefined): CardioType | null {
  const t = (typeKey ?? "").toLowerCase();
  if (/strength|yoga|pilates|breathwork|meditation|hiit/.test(t)) return null;
  if (t.includes("treadmill") || t.includes("indoor_running")) return "laufband";
  if (t.includes("elliptical")) return "crosstrainer";
  if (t.includes("rowing")) return "rudergeraet";
  if (t.includes("indoor_cycling") || t.includes("virtual_ride") || t.includes("spinning")) return "ergometer";
  if (t.includes("walking") || t.includes("hiking")) return "gehen";
  if (t.includes("running")) return "laufen";
  if (t.includes("cycling") || t.includes("biking") || t.includes("ride")) return "velo";
  return "andere";
}

/** „2026-11-20 07:00:00“ (GMT) oder Epoch-Millisekunden → ISO. */
function startIso(a: z.infer<typeof activitySchema>): string | null {
  if (a.startTimeGMT && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(a.startTimeGMT)) {
    const d = new Date(`${a.startTimeGMT.replace(" ", "T").replace(/Z$/, "")}Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (a.beginTimestamp) return new Date(a.beginTimestamp).toISOString();
  return null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const opt = <T,>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);

export interface GarminImport {
  activities: CardioInput[];
  /** Übersprungen (z. B. Krafttraining, fehlende Startzeit, unplausibel). */
  skipped: number;
  days: { date: string; steps?: number; restingHr?: number }[];
}

export function mapGarminResponse(raw: unknown): GarminImport {
  const r = garminResponseSchema.parse(raw);
  const activities: CardioInput[] = [];
  let skipped = 0;
  for (const item of r.activities) {
    const p = activitySchema.safeParse(item);
    if (!p.success) {
      skipped++;
      continue;
    }
    const a = p.data;
    const type = mapGarminType(a.activityType?.typeKey);
    const startedAt = startIso(a);
    const seconds = a.duration ?? a.elapsedDuration;
    if (!type || !startedAt || !seconds) {
      skipped++;
      continue;
    }
    const input: CardioInput = {
      startedAt,
      source: "garmin",
      type,
      durationMin: r1(seconds / 60),
      // Garmin liefert Meter; Laufband ohne Fusspod oft 0 → leer lassen, Distanz wird nachgetragen.
      distanceKm: a.distance ? Math.round(a.distance / 10) / 100 : undefined,
      kcal: a.calories ? Math.round(a.calories) : undefined,
      avgHr: opt(a.averageHR) ? Math.round(a.averageHR!) : undefined,
      maxHr: opt(a.maxHR) ? Math.round(a.maxHR!) : undefined,
      rawRef: `garmin:${a.activityId}`,
    };
    if (cardioInputSchema.safeParse(input).success) activities.push(input);
    else skipped++;
  }
  const byDate = new Map<string, { date: string; steps?: number; restingHr?: number }>();
  const day = (d: string) => {
    if (!byDate.has(d)) byDate.set(d, { date: d });
    return byDate.get(d)!;
  };
  for (const s of r.steps) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(s.calendarDate) && s.totalSteps != null && s.totalSteps >= 0 && s.totalSteps <= 100000) {
      day(s.calendarDate).steps = Math.round(s.totalSteps);
    }
  }
  for (const h of r.resting) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(h.calendarDate) && h.restingHeartRate != null && h.restingHeartRate >= 30 && h.restingHeartRate <= 120) {
      day(h.calendarDate).restingHr = Math.round(h.restingHeartRate);
    }
  }
  return { activities, skipped, days: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

/**
 * Abrufzeitraum für „Abrufen“: ab dem Tag vor dem letzten Abruf (spät synchronisierte
 * Uhrendaten), beim ersten Mal die letzten 14 Tage; höchstens 31 Tage.
 */
export function garminRange(lastFetch: string | undefined, today: string): { from: string; to: string } {
  const d = (s: string) => {
    const [y, m, dd] = s.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, dd));
  };
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const t = d(today);
  const earliest = new Date(t.getTime() - 30 * 86400000);
  let from = lastFetch && /^\d{4}-\d{2}-\d{2}$/.test(lastFetch) ? new Date(d(lastFetch).getTime() - 86400000) : new Date(t.getTime() - 13 * 86400000);
  if (from < earliest) from = earliest;
  if (from > t) from = t;
  return { from: iso(from), to: today };
}
