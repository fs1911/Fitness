import { GIRTH_RANGE, WEIGHT_RANGE, suggestAdjustment, type AdjustmentSuggestion } from "@/domain/bodyProgress";
import type { Measurement } from "@/domain/food";
import { toDateInputValue } from "@/domain/format";
import { type FitnessDB, newId, nowIso } from "../db";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function createBodyRepository(db: FitnessDB) {
  const repo = {
    async weights() {
      return (await db.weightLogs.toArray()).sort((a, b) => a.id.localeCompare(b.id));
    },
    /** Morgengewicht (ein Wert pro Tag, überschreibt). */
    async logWeight(date: string, kg: number) {
      if (!DATE.test(date)) throw new Error("Ungültiges Datum.");
      if (!(kg >= WEIGHT_RANGE.min && kg <= WEIGHT_RANGE.max)) {
        throw new Error(`Gewicht zwischen ${WEIGHT_RANGE.min} und ${WEIGHT_RANGE.max} kg.`);
      }
      await db.weightLogs.put({ id: date, kg: Math.round(kg * 10) / 10, updatedAt: nowIso() });
    },
    deleteWeight(date: string) {
      return db.weightLogs.delete(date);
    },

    async measurements() {
      return (await db.measurements.toArray()).sort((a, b) => a.id.localeCompare(b.id));
    },
    async logMeasurement(date: string, m: Omit<Measurement, "id" | "updatedAt">) {
      if (!DATE.test(date)) throw new Error("Ungültiges Datum.");
      const vals = [m.waistCm, m.chestCm, m.armCm].filter((v) => v !== undefined) as number[];
      if (vals.length === 0) throw new Error("Mindestens einen Umfang eingeben.");
      if (vals.some((v) => !(v >= GIRTH_RANGE.min && v <= GIRTH_RANGE.max))) {
        throw new Error(`Umfänge zwischen ${GIRTH_RANGE.min} und ${GIRTH_RANGE.max} cm.`);
      }
      await db.measurements.put({ id: date, ...m, updatedAt: nowIso() });
    },

    async photos() {
      return (await db.progressPhotos.toArray()).sort((a, b) => b.date.localeCompare(a.date));
    },
    async addPhoto(date: string, data: ArrayBuffer, mimeType: string) {
      if (!DATE.test(date)) throw new Error("Ungültiges Datum.");
      if (!mimeType.startsWith("image/")) throw new Error("Nur Bilddateien.");
      await db.progressPhotos.add({ id: newId(), date, mimeType, data, createdAt: nowIso() });
    },
    deletePhoto(id: string) {
      return db.progressPhotos.delete(id);
    },

    async adjustments() {
      return (await db.adjustments.toArray()).sort((a, b) => b.date.localeCompare(a.date));
    },

    /** Aktueller Anpassungsvorschlag (oder null). Umrechnung über die erste Kohlenhydrat-Lieblingszutat. */
    async currentSuggestion(today: string = toDateInputValue(new Date())): Promise<AdjustmentSuggestion | null> {
      const weights = (await repo.weights()).map((w) => ({ date: w.id, kg: w.kg }));
      const last = (await repo.adjustments())[0];
      const favIds = (await db.foodPrefs.where("kind").equals("ingredient").toArray()).map((p) => p.ingredientId!);
      const ings = await db.ingredients.bulkGet(favIds);
      const carb = ings.find((i) => i?.category === "kohlenhydrat" && i.per100.kcal > 150) ?? ings.find((i) => i?.category === "kohlenhydrat");
      return suggestAdjustment({ weights, today, lastAdjustmentDate: last?.date, carbSource: carb ?? undefined });
    },

    /** Vorschlag bestätigen (wirkt auf das Kalorienziel der geplanten Mahlzeiten) oder ablehnen. */
    async decide(s: AdjustmentSuggestion, accept: boolean, today: string = toDateInputValue(new Date())) {
      await db.transaction("rw", db.adjustments, db.profile, async () => {
        await db.adjustments.add({
          id: newId(),
          date: today,
          deltaKcal: s.deltaKcal,
          description: s.description,
          weeklyChangeKg: s.weeklyLossKg,
          status: accept ? "accepted" : "rejected",
          createdAt: nowIso(),
        });
        if (accept) {
          const p = await db.profile.get("me");
          if (p) {
            const next = Math.max(-1500, Math.min(1500, (p.kcalAdjustment ?? 0) + s.deltaKcal));
            await db.profile.put({ ...p, kcalAdjustment: next, updatedAt: nowIso() });
          }
        }
      });
    },
  };
  return repo;
}

export type BodyRepository = ReturnType<typeof createBodyRepository>;
