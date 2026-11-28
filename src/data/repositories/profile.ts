import { z } from "zod";
import type { UserProfile } from "@/domain/types";
import { type FitnessDB, nowIso } from "../db";

const mealSchema = z.object({
  id: z.enum(["mittag", "abend"]),
  name: z.string().min(1).max(30),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Uhrzeit im Format HH:mm"),
  kcalSharePct: z.number().min(0).max(100),
  proteinSharePct: z.number().min(0).max(100),
});

export const profileSchema = z
  .object({
    id: z.literal("me"),
    sex: z.enum(["m", "w"]),
    birthYear: z.number().int().min(1920).max(2015),
    heightCm: z.number().min(120).max(240),
    weightKg: z.number().min(35).max(350),
    goalWeightKg: z.number().min(35).max(350),
    activityFactor: z.number().min(1.1).max(2.2),
    deficitPct: z.number().min(0).max(35),
    proteinPerKgGoal: z.number().min(1).max(3),
    fatMinG: z.number().min(20).max(250),
    fatMaxG: z.number().min(20).max(250),
    kcalAdjustment: z.number().min(-1500).max(1500).optional(),
    meals: z.array(mealSchema).length(2),
    updatedAt: z.string().min(1),
  })
  .refine((p) => p.fatMinG <= p.fatMaxG, { message: "Fett: Minimum darf nicht über dem Maximum liegen." })
  .refine((p) => Math.abs(p.meals.reduce((s, m) => s + m.kcalSharePct, 0) - 100) < 0.5, {
    message: "Kalorienanteile der Mahlzeiten müssen zusammen 100 % ergeben.",
  })
  .refine((p) => Math.abs(p.meals.reduce((s, m) => s + m.proteinSharePct, 0) - 100) < 0.5, {
    message: "Proteinanteile der Mahlzeiten müssen zusammen 100 % ergeben.",
  });

export function createProfileRepository(db: FitnessDB) {
  return {
    get() {
      return db.profile.get("me");
    },
    async save(input: Omit<UserProfile, "id" | "updatedAt">): Promise<UserProfile> {
      const candidate = { ...input, id: "me" as const, updatedAt: nowIso() };
      const parsed = profileSchema.safeParse(candidate);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Ungültiges Profil.");
      await db.profile.put(parsed.data);
      return parsed.data;
    },
  };
}

export type ProfileRepository = ReturnType<typeof createProfileRepository>;
