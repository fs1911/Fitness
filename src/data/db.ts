import Dexie, { type EntityTable } from "dexie";
import type {
  Device,
  DeviceImageBlob,
  Exercise,
  ExerciseSetting,
  MetaEntry,
  SessionExercise,
  SetEntry,
  TemplateSlot,
  UserProfile,
  UserSettings,
  WorkoutSession,
  WorkoutTemplate,
} from "@/domain/types";
import type { CardioSession, DailyMetric } from "@/domain/cardio";

import type {
  CalorieAdjustment,
  Measurement,
  ProgressPhoto,
  WeightLog,
  Dish,
  Exclusion,
  FoodPref,
  FreestyleLog,
  Ingredient,
  MealPlanEntry,
  MealTemplate,
  PrepProgress,
  ShoppingCheck,
} from "@/domain/food";

export const DB_NAME = "cybex-split";

export class FitnessDB extends Dexie {
  devices!: EntityTable<Device, "id">;
  deviceImages!: EntityTable<DeviceImageBlob, "id">;
  exercises!: EntityTable<Exercise, "id">;
  exerciseSettings!: EntityTable<ExerciseSetting, "id">;
  templates!: EntityTable<WorkoutTemplate, "id">;
  templateSlots!: EntityTable<TemplateSlot, "id">;
  sessions!: EntityTable<WorkoutSession, "id">;
  sessionExercises!: EntityTable<SessionExercise, "id">;
  sets!: EntityTable<SetEntry, "id">;
  settings!: EntityTable<UserSettings, "id">;
  meta!: EntityTable<MetaEntry, "key">;
  profile!: EntityTable<UserProfile, "id">;
  ingredients!: EntityTable<Ingredient, "id">;
  foodPrefs!: EntityTable<FoodPref, "id">;
  exclusions!: EntityTable<Exclusion, "id">;
  dishes!: EntityTable<Dish, "id">;
  mealPlans!: EntityTable<MealPlanEntry, "id">;
  mealTemplates!: EntityTable<MealTemplate, "id">;
  prepProgress!: EntityTable<PrepProgress, "id">;
  shoppingChecks!: EntityTable<ShoppingCheck, "id">;
  freestyleLogs!: EntityTable<FreestyleLog, "id">;
  weightLogs!: EntityTable<WeightLog, "id">;
  measurements!: EntityTable<Measurement, "id">;
  progressPhotos!: EntityTable<ProgressPhoto, "id">;
  adjustments!: EntityTable<CalorieAdjustment, "id">;
  cardioSessions!: EntityTable<CardioSession, "id">;
  dailyMetrics!: EntityTable<DailyMetric, "id">;
  /** Lokaler Sync-Stand: Hash je Zeile beim letzten Abgleich (nicht im Backup). */
  syncState!: EntityTable<{ key: string; hash: string }, "key">;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      devices: "id, muscleGroup",
      deviceImages: "id",
      exercises: "id, deviceId, muscleGroup",
      exerciseSettings: "id, exerciseId, deviceId",
      templates: "id, split",
      templateSlots: "id, templateId, exerciseId",
      sessions: "id, status, startedAt, templateId",
      sessionExercises: "id, sessionId, exerciseId",
      sets: "id, sessionId, sessionExerciseId, exerciseId, [exerciseId+deviceId]",
      settings: "id",
      meta: "key",
    });
    // v2: persönliches Profil (Ernährung)
    this.version(2).stores({ profile: "id" });
    // v3: Zutaten, Vorlieben, Ausschlüsse, Gerichte, Tagesplan, Vorlagen
    this.version(3).stores({
      ingredients: "id, category, name",
      foodPrefs: "id, kind, ingredientId",
      exclusions: "id",
      dishes: "id, slot, createdAt",
      mealPlans: "id, date",
      mealTemplates: "id",
    });
    // v4: Meal-Prep (Kochfortschritt, Einkaufsliste, Freestyle-Log)
    this.version(4).stores({ prepProgress: "id", shoppingChecks: "id", freestyleLogs: "id" });
    // v5: Körperwerte und Anpassungen
    this.version(5).stores({ weightLogs: "id", measurements: "id", progressPhotos: "id, date", adjustments: "id, date" });
    this.version(6).stores({ cardioSessions: "id, startedAt", dailyMetrics: "id" });
    this.version(7).stores({ syncState: "key" });
  }

  get allTables() {
    return [
      this.devices,
      this.deviceImages,
      this.exercises,
      this.exerciseSettings,
      this.templates,
      this.templateSlots,
      this.sessions,
      this.sessionExercises,
      this.sets,
      this.settings,
      this.meta,
      this.profile,
      this.ingredients,
      this.foodPrefs,
      this.exclusions,
      this.dishes,
      this.mealPlans,
      this.mealTemplates,
      this.prepProgress,
      this.shoppingChecks,
      this.freestyleLogs,
      this.weightLogs,
      this.measurements,
      this.progressPhotos,
      this.adjustments,
      this.cardioSessions,
      this.dailyMetrics,
    ];
  }
}

export const db = new FitnessDB();

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
