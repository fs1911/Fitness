import { DEFAULT_PLATES_KG } from "@/domain/plates";
import type { UserSettings } from "@/domain/types";
import { type FitnessDB, nowIso } from "../db";

export const DEFAULT_SETTINGS: UserSettings = {
  id: "user",
  availablePlatesKg: DEFAULT_PLATES_KG,
  restTimerEnabled: true,
  defaultRestSeconds: 90,
  includeWarmupInVolume: false,
  updatedAt: new Date(0).toISOString(),
};

export function createSettingsRepository(db: FitnessDB) {
  return {
    async get(): Promise<UserSettings> {
      return (await db.settings.get("user")) ?? DEFAULT_SETTINGS;
    },
    async update(patch: Partial<Omit<UserSettings, "id">>) {
      if (patch.weekPlan && patch.weekPlan.length !== 7) throw new Error("Wochenplan braucht 7 Tage.");
      if (patch.prepSessions) {
        const covered = new Set<number>();
        for (const ps of patch.prepSessions) {
          if (!Number.isInteger(ps.cookWeekday) || ps.cookWeekday < 0 || ps.cookWeekday > 6) throw new Error("Ungültiger Kochtag.");
          for (const w of ps.coversWeekdays) {
            if (!Number.isInteger(w) || w < 0 || w > 6) throw new Error("Ungültiger Verzehrtag.");
            if (covered.has(w)) throw new Error("Jeder Verzehrtag darf nur von einer Kochsession abgedeckt werden.");
            covered.add(w);
          }
        }
      }
      const lo = patch.zone2LowPct;
      const hi = patch.zone2HighPct;
      if ((lo !== undefined && !(lo >= 40 && lo <= 90)) || (hi !== undefined && !(hi >= 45 && hi <= 95))) {
        throw new Error("Zone-2-Grenzen: 40–95 % der Maximalfrequenz.");
      }
      if (lo !== undefined && hi !== undefined && lo >= hi) throw new Error("Untere Zone-2-Grenze muss unter der oberen liegen.");
      if (patch.programStartDate && !/^\d{4}-\d{2}-\d{2}$/.test(patch.programStartDate)) {
        throw new Error("Ungültiges Datum.");
      }
      if (
        patch.deloadAfterWeeks !== undefined &&
        (!Number.isInteger(patch.deloadAfterWeeks) || patch.deloadAfterWeeks < 4 || patch.deloadAfterWeeks > 12)
      ) {
        throw new Error("Deload-Rhythmus: 4 bis 12 Wochen.");
      }
      if (patch.defaultIncrementKg !== undefined && !(patch.defaultIncrementKg > 0 && patch.defaultIncrementKg <= 50)) {
        throw new Error("Gewichtsstufe: über 0 bis 50 kg.");
      }
      if (patch.availablePlatesKg?.some((p) => !Number.isFinite(p) || p <= 0)) {
        throw new Error("Scheibengrössen müssen positive Zahlen sein.");
      }
      if (
        patch.defaultRestSeconds !== undefined &&
        (!Number.isInteger(patch.defaultRestSeconds) || patch.defaultRestSeconds < 0)
      ) {
        throw new Error("Pausenzeit: ganze Sekunden ≥ 0.");
      }
      const current = (await db.settings.get("user")) ?? DEFAULT_SETTINGS;
      const plates = patch.availablePlatesKg
        ? [...new Set(patch.availablePlatesKg)].sort((a, b) => a - b)
        : current.availablePlatesKg;
      await db.settings.put({ ...current, ...patch, availablePlatesKg: plates, updatedAt: nowIso() });
    },
  };
}

export type SettingsRepository = ReturnType<typeof createSettingsRepository>;
