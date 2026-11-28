/**
 * Domänentypen der App.
 *
 * Begriffe:
 * - Device: physisches Gerät im Studio (z. B. eine Kombimaschine).
 * - Exercise: Übung. Eine Übung ist genau einem Gerät zugeordnet; mehrere
 *   Übungen können dasselbe Gerät nutzen (Butterfly / Reverse Butterfly).
 * - TemplateSlot: Übungsposition innerhalb einer Trainingsvorlage, inkl.
 *   alternativer Übungen (z. B. Beinpresse Block ↔ Scheiben).
 * - SessionExercise: tatsächlich durchgeführte Übung in einer Einheit,
 *   mit Snapshot der Vorlagen- und Gerätedaten zum Zeitpunkt des Starts.
 * - SetEntry: einzelner Satz inkl. gespeicherter Berechnungsgrundlage.
 */

export type ISODateString = string;

export const MUSCLE_GROUPS = [
  "brust",
  "ruecken",
  "schultern",
  "nacken",
  "bizeps",
  "trizeps",
  "bauch",
  "beine",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  brust: "Brust",
  ruecken: "Rücken",
  schultern: "Schultern",
  nacken: "Nacken",
  bizeps: "Bizeps",
  trizeps: "Trizeps",
  bauch: "Bauch",
  beine: "Beine",
};

export type Split = "A" | "B";

/** Muskelgruppen-Zuordnung des Splits (A: Oberkörper, B: Beine inkl. Rückenstrecker und Bauch). */
export const SPLIT_MUSCLE_GROUPS: Record<Split, MuscleGroup[]> = {
  A: ["brust", "ruecken", "schultern", "nacken", "bizeps", "trizeps", "bauch"],
  B: ["beine", "ruecken", "bauch"],
};

export const DEVICE_BRANDS = ["Cybex", "Life Fitness", "Offen"] as const;
export type DeviceBrand = (typeof DEVICE_BRANDS)[number];
export const DEVICE_BRAND_LABELS: Record<DeviceBrand, string> = {
  Cybex: "Cybex",
  "Life Fitness": "Life Fitness",
  Offen: "Marke noch nicht hinterlegt",
};

/** Plan für einen Wochentag. */
export type DayPlan = "A" | "B" | "cardio" | "frei";
export const DAY_PLAN_LABELS: Record<DayPlan, string> = {
  A: "Training A",
  B: "Training B",
  cardio: "Zone-2-Cardio (optional)",
  frei: "Frei",
};

/** Programmphase der Woche. */
export type ProgramPhase = "einstieg" | "normal" | "deload";
export const PROGRAM_PHASE_LABELS: Record<ProgramPhase, string> = {
  einstieg: "Einstiegswoche (1 Satz weniger)",
  normal: "Normale Woche",
  deload: "Deload-Woche (1 Satz weniger, ca. 10 % weniger Gewicht)",
};

/** Beladungsart / Gerätevariante. */
export type LoadingType = "selectorized" | "plate_loaded";

export const LOADING_TYPE_LABELS: Record<LoadingType, string> = {
  selectorized: "Gewichtsblock (Steckstift)",
  plate_loaded: "Gewichtsscheiben (Plate-loaded)",
};

export type DeviceImage =
  | { kind: "illustration" }
  | { kind: "upload"; blobId: string; fileName?: string }
  | { kind: "url"; url: string; source: string; license?: string };

export interface Device {
  id: string;
  brand: DeviceBrand;
  name: string;
  /** Konkrete Modellbezeichnung – nur wenn verifiziert eingetragen. */
  model?: string;
  series?: string;
  muscleGroup: MuscleGroup;
  description?: string;
  loadingType: LoadingType;
  /** Gewichtsabstufung am Gewichtsblock, z. B. 5 kg. */
  weightIncrementKg?: number;
  /** Freitext zur Gewichtsabstufung, z. B. „5 kg-Schritte, Zusatzgewicht 2,5 kg“. */
  weightStepsNote?: string;
  /** Geräte-spezifische Scheibengrössen (überschreibt Benutzereinstellung). */
  availablePlatesKg?: number[];
  /** Verifiziertes Start-/Schlittengewicht (nur Plate-loaded, nur wenn bekannt). */
  startWeightKg?: number;
  /** Fliesst das Startgewicht in die dokumentierte Gewichtskennzahl ein? */
  includeStartWeight?: boolean;
  /** Schlüssel der mitgelieferten Illustration. */
  illustrationKey?: string;
  image: DeviceImage;
  isSeed: boolean;
  archivedAt?: ISODateString;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface DeviceImageBlob {
  id: string;
  mimeType: string;
  /** ArrayBuffer statt Blob: robuster über Browser hinweg und im Backup. */
  data: ArrayBuffer;
  createdAt: ISODateString;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  deviceId: string;
  /** Ausführungsvariante, z. B. „sitzend“ oder „liegend“. */
  variantLabel?: string;
  description?: string;
  /** Übungsspezifische Illustration, z. B. bei Kombimaschinen (Bewegungsrichtung). */
  illustrationKey?: string;
  /** Ausführungshinweise für die Übungsbibliothek. */
  cues?: string[];
  isSeed: boolean;
  archivedAt?: ISODateString;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** Persönliche Einstellungen pro Übung UND Gerät. */
export interface ExerciseSetting {
  /** `${exerciseId}__${deviceId}` */
  id: string;
  exerciseId: string;
  deviceId: string;
  seatHeight?: string;
  startPosition?: string;
  backrest?: string;
  grip?: string;
  notes?: string;
  updatedAt: ISODateString;
}

export interface WorkoutTemplate {
  id: string;
  split: Split;
  name: string;
  description: string;
  allowedMuscleGroups: MuscleGroup[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface TemplateSlot {
  id: string;
  templateId: string;
  order: number;
  /** Optionale Bezeichnung der Position, z. B. „Beinpresse“. */
  label?: string;
  exerciseId: string;
  /** Bereits zugeordnete Alternativen (z. B. andere Gerätevariante). */
  alternativeExerciseIds: string[];
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSeconds?: number;
  active: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type SessionStatus = "in_progress" | "paused" | "completed" | "aborted";

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  in_progress: "Läuft",
  paused: "Pausiert",
  completed: "Abgeschlossen",
  aborted: "Abgebrochen",
};

export interface RestTimerState {
  endsAt: number;
  durationSec: number;
}

export interface WorkoutSession {
  id: string;
  templateId: string;
  split: Split;
  templateName: string;
  status: SessionStatus;
  startedAt: ISODateString;
  endedAt?: ISODateString;
  pausedAt?: ISODateString;
  pausedDurationMs: number;
  notes: string;
  restTimer?: RestTimerState;
  /** Programmphase beim Start (bestimmt die Satzanzahl im Snapshot). */
  phase?: ProgramPhase;
  /** Gesetzt, wenn eine abgeschlossene Einheit nachträglich korrigiert wurde. */
  editedAt?: ISODateString;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** Eingabemodus für Gewichte. */
export type WeightMode = "block" | "plates_total" | "plates_calc";

export interface ExerciseSnapshot {
  exerciseName: string;
  variantLabel?: string;
  deviceName: string;
  deviceModel?: string;
  muscleGroup: MuscleGroup;
  loadingType: LoadingType;
  settingsText: string;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
  restSeconds?: number;
}

export type SessionExerciseStatus = "active" | "skipped";

export interface SessionExercise {
  id: string;
  sessionId: string;
  order: number;
  slotId?: string;
  exerciseId: string;
  /** Tatsächlich verwendetes Gerät. */
  deviceId: string;
  alternativeExerciseIds: string[];
  snapshot: ExerciseSnapshot;
  status: SessionExerciseStatus;
  weightMode: WeightMode;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface PlateCount {
  kg: number;
  count: number;
}

/**
 * Berechnungsgrundlage eines Satzes. Wird pro Satz gespeichert, damit
 * spätere Änderungen an Geräteeinstellungen historische Werte nicht neu
 * interpretieren.
 */
export type WeightBasis =
  | { mode: "block" }
  | {
      mode: "plates_total";
      platesKg: number | null;
      includesStartWeight: boolean;
      startWeightKg?: number;
    }
  | {
      mode: "plates_calc";
      platesKg: number | null;
      symmetric: boolean;
      left: PlateCount[];
      right: PlateCount[];
      includesStartWeight: boolean;
      startWeightKg?: number;
    };

export interface SetEntry {
  id: string;
  sessionId: string;
  sessionExerciseId: string;
  /** Denormalisiert für schnelle Historien-Abfragen. */
  exerciseId: string;
  deviceId: string;
  index: number;
  /** Dokumentierte Gewichtskennzahl in kg. */
  weightKg: number | null;
  reps: number | null;
  completed: boolean;
  isWarmup: boolean;
  /** Wiederholungen im Tank (RIR), 0–5. */
  rir?: number;
  note?: string;
  weightBasis: WeightBasis;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface UserSettings {
  id: "user";
  availablePlatesKg: number[];
  restTimerEnabled: boolean;
  defaultRestSeconds: number;
  includeWarmupInVolume: boolean;
  lastBackupAt?: ISODateString;
  /** Wochenplan: Index 0 = Sonntag … 6 = Samstag. */
  weekPlan?: DayPlan[];
  /** Start des aktuellen Programms (yyyy-mm-dd). */
  programStartDate?: string;
  /** Deload nach so vielen Trainingswochen (6–8). */
  deloadAfterWeeks?: number;
  /** Gewichtsstufe für Progressionsvorschläge, falls das Gerät keine hat. */
  defaultIncrementKg?: number;
  /** Meal-Prep-Rhythmus: Kochtag → Verzehrtage (Wochentage, 0 = Sonntag). */
  prepSessions?: { cookWeekday: number; coversWeekdays: number[] }[];
  /** Abendessen in der Wochenplanung: Standardvorlage oder Generator. */
  dinnerMode?: "vorlage" | "generator";
  /** Zone 2 in % der geschätzten Maximalfrequenz (Standard 60–70). */
  zone2LowPct?: number;
  zone2HighPct?: number;
  updatedAt: ISODateString;
}

export type Sex = "m" | "w";

export interface MealSlotSetting {
  id: "mittag" | "abend";
  name: string;
  /** Uhrzeit HH:mm */
  time: string;
  /** Anteil an den Tageskalorien in %. */
  kcalSharePct: number;
  /** Anteil am Tagesprotein in %. */
  proteinSharePct: number;
}

/** Persönliches Profil für Energie- und Makroberechnung (nur lokal bzw. eigene Daten). */
export interface UserProfile {
  id: "me";
  sex: Sex;
  birthYear: number;
  heightCm: number;
  weightKg: number;
  goalWeightKg: number;
  /** PAL-Faktor für den Gesamtumsatz. */
  activityFactor: number;
  /** Kaloriendefizit in % vom Gesamtumsatz. */
  deficitPct: number;
  /** Protein in g pro kg Zielgewicht. */
  proteinPerKgGoal: number;
  fatMinG: number;
  fatMaxG: number;
  /** Bestätigte Anpassung der Tageskalorien (kcal, negativ = weniger), wirkt auf die Kohlenhydrate. */
  kcalAdjustment?: number;
  meals: MealSlotSetting[];
  updatedAt: ISODateString;
}

export interface MetaEntry {
  key: string;
  value: string;
}
