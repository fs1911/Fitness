import type { DayPlan, MuscleGroup, ProgramPhase, SessionExercise, SetEntry, WorkoutSession } from "./types";
import { isWorkingSet } from "./metrics";
import { startOfWeek } from "./format";

/** Standard-Wochenplan (Index 0 = Sonntag): Mo A, Di B, Mi Zone 2, Do A, Fr B, Sa/So frei. */
export const DEFAULT_WEEK_PLAN: DayPlan[] = ["frei", "A", "B", "cardio", "A", "B", "frei"];
export const DEFAULT_DELOAD_AFTER_WEEKS = 7;
export const DEFAULT_INCREMENT_KG = 5;

const DAY_MS = 86_400_000;

function parseLocalDate(yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Trainingswoche seit Programmstart (1-basiert, Woche beginnt am Montag). */
export function programWeek(programStartDate: string, today: Date = new Date()): number {
  const start = startOfWeek(parseLocalDate(programStartDate));
  const current = startOfWeek(today);
  return Math.floor(Math.round((current.getTime() - start.getTime()) / DAY_MS) / 7) + 1;
}

/**
 * Programmphase der aktuellen Woche:
 * - Wochen 1–2: Einstieg (ein Satz weniger),
 * - nach `deloadAfterWeeks` Trainingswochen folgt eine Deload-Woche, danach beginnt der Zyklus neu
 *   (ohne erneute Einstiegswochen).
 */
export function programPhase(
  programStartDate: string | undefined,
  deloadAfterWeeks: number = DEFAULT_DELOAD_AFTER_WEEKS,
  today: Date = new Date(),
): { week: number; phase: ProgramPhase; weeksUntilDeload: number } | null {
  if (!programStartDate) return null;
  const week = programWeek(programStartDate, today);
  if (week < 1) return { week, phase: "normal", weeksUntilDeload: deloadAfterWeeks };
  const cycle = deloadAfterWeeks + 1;
  const pos = (week - 1) % cycle; // 0 … deloadAfterWeeks
  const phase: ProgramPhase = pos === deloadAfterWeeks ? "deload" : week <= 2 ? "einstieg" : "normal";
  return { week, phase, weeksUntilDeload: phase === "deload" ? 0 : deloadAfterWeeks - pos };
}

/** Satzanzahl gemäss Phase: Einstieg und Deload je ein Satz weniger (mindestens 1). */
export function setsForPhase(targetSets: number, phase: ProgramPhase | undefined): number {
  if (phase === "einstieg" || phase === "deload") return Math.max(1, targetSets - 1);
  return targetSets;
}

export function plannedFor(weekPlan: DayPlan[] | undefined, date: Date = new Date()): DayPlan {
  return (weekPlan ?? DEFAULT_WEEK_PLAN)[date.getDay()] ?? "frei";
}

export function plannedTrainingsPerWeek(weekPlan: DayPlan[] | undefined): number {
  return (weekPlan ?? DEFAULT_WEEK_PLAN).filter((d) => d === "A" || d === "B").length;
}

// ---------- Doppelte Progression ----------

export type ProgressionSuggestion =
  | { kind: "increase"; fromKg: number; toKg: number; reason: string }
  | { kind: "hold"; weightKg: number; reason: string }
  | { kind: "none" };

/**
 * Doppelte Progression: Erreichen in der letzten Durchführung alle Arbeitssätze
 * die obere Wiederholungszahl, wird die nächste Gewichtsstufe vorgeschlagen.
 * Sonst: Gewicht halten und Wiederholungen steigern.
 */
export function suggestProgression(
  lastSets: Pick<SetEntry, "completed" | "weightKg" | "reps" | "isWarmup">[],
  targetRepsMax: number,
  incrementKg: number = DEFAULT_INCREMENT_KG,
): ProgressionSuggestion {
  const working = lastSets.filter(isWorkingSet) as { weightKg: number; reps: number }[];
  if (working.length === 0) return { kind: "none" };
  const top = Math.max(...working.map((s) => s.weightKg));
  const atTop = working.filter((s) => s.weightKg === top);
  const allHitMax = working.every((s) => s.reps >= targetRepsMax);
  if (allHitMax) {
    const toKg = Math.round((top + incrementKg) * 100) / 100;
    return {
      kind: "increase",
      fromKg: top,
      toKg,
      reason: `Alle ${working.length} Arbeitssätze mit ${targetRepsMax}+ Wdh. – nächste Stufe.`,
    };
  }
  const best = Math.max(...atTop.map((s) => s.reps));
  return {
    kind: "hold",
    weightKg: top,
    reason: `Gewicht halten und Wiederholungen steigern (bisher max. ${best}, Ziel ${targetRepsMax} in allen Sätzen).`,
  };
}

// ---------- Wochenauswertung ----------

export interface MuscleGroupWeek {
  muscleGroup: MuscleGroup;
  workingSets: number;
  volume: number;
}

/** Arbeitssätze und Volumen pro Muskelgruppe für abgeschlossene Einheiten im Zeitraum. */
export function weeklyVolumeByMuscle(
  sessions: Pick<WorkoutSession, "id" | "status" | "startedAt">[],
  sessionExercises: Pick<SessionExercise, "id" | "sessionId" | "snapshot">[],
  sets: SetEntry[],
  from: Date,
  to: Date,
): MuscleGroupWeek[] {
  const valid = new Set(
    sessions
      .filter((s) => s.status === "completed")
      .filter((s) => {
        const t = new Date(s.startedAt);
        return t >= from && t < to;
      })
      .map((s) => s.id),
  );
  const seGroup = new Map(
    sessionExercises.filter((se) => valid.has(se.sessionId)).map((se) => [se.id, se.snapshot.muscleGroup]),
  );
  const acc = new Map<MuscleGroup, MuscleGroupWeek>();
  for (const s of sets) {
    const mg = seGroup.get(s.sessionExerciseId);
    if (!mg || !isWorkingSet(s)) continue;
    const row = acc.get(mg) ?? { muscleGroup: mg, workingSets: 0, volume: 0 };
    row.workingSets += 1;
    row.volume += s.weightKg! * s.reps!;
    acc.set(mg, row);
  }
  return [...acc.values()].sort((a, b) => b.workingSets - a.workingSets);
}

/**
 * Streak: Anzahl aufeinanderfolgender Wochen (Mo–So), in denen mindestens die geplante
 * Anzahl Trainings abgeschlossen wurde. Die laufende Woche zählt nur, wenn sie schon erfüllt ist.
 */
export function trainingStreak(
  completedStartedAt: string[],
  plannedPerWeek: number,
  today: Date = new Date(),
): number {
  if (plannedPerWeek <= 0) return 0;
  const counts = new Map<number, number>();
  for (const iso of completedStartedAt) {
    const key = startOfWeek(new Date(iso)).getTime();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let week = startOfWeek(today);
  let streak = 0;
  if ((counts.get(week.getTime()) ?? 0) >= plannedPerWeek) streak++;
  for (;;) {
    week = new Date(week.getFullYear(), week.getMonth(), week.getDate() - 7);
    if ((counts.get(week.getTime()) ?? 0) >= plannedPerWeek) streak++;
    else break;
  }
  return streak;
}
