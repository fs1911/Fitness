/**
 * 4-Tage-Plan (Mo A, Di B, Do A, Fr B): Reihenfolge, Sätze, Wiederholungsbereich und Pausen.
 * Wird per Migration auf die bestehenden Vorlagen angewendet; Übungs-IDs bleiben, damit
 * die Historie gleicher Übungen erhalten bleibt.
 */
export interface PlanSlot {
  id: string;
  exerciseId: string;
  alternativeExerciseIds?: string[];
  label?: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
}

export const PLAN_V2_A: PlanSlot[] = [
  { id: "slot-a-1", exerciseId: "ex-chest-press", sets: 3, repsMin: 6, repsMax: 10, restSeconds: 150 },
  {
    id: "slot-a-3",
    exerciseId: "ex-lat-pulldown",
    alternativeExerciseIds: ["ex-lat-cable"],
    label: "Latzug breit",
    sets: 3,
    repsMin: 8,
    repsMax: 12,
    restSeconds: 120,
  },
  { id: "slot-a-4", exerciseId: "ex-row", label: "Rudern sitzend", sets: 3, repsMin: 8, repsMax: 12, restSeconds: 120 },
  { id: "slot-a-9", exerciseId: "ex-shoulder-press", sets: 3, repsMin: 8, repsMax: 12, restSeconds: 120 },
  { id: "slot-a-2", exerciseId: "ex-butterfly", sets: 2, repsMin: 12, repsMax: 15, restSeconds: 90 },
  { id: "slot-a-10", exerciseId: "ex-lateral-raise", sets: 3, repsMin: 12, repsMax: 15, restSeconds: 90 },
  { id: "slot-a-5", exerciseId: "ex-reverse-butterfly", label: "Reverse Fly", sets: 2, repsMin: 12, repsMax: 15, restSeconds: 90 },
  { id: "slot-a-6", exerciseId: "ex-biceps-curl", sets: 3, repsMin: 10, repsMax: 12, restSeconds: 90 },
  {
    id: "slot-a-7",
    exerciseId: "ex-triceps-pushdown",
    alternativeExerciseIds: ["ex-triceps-extension"],
    label: "Trizeps",
    sets: 3,
    repsMin: 10,
    repsMax: 12,
    restSeconds: 90,
  },
  { id: "slot-a-11", exerciseId: "ex-neck-shrug", sets: 2, repsMin: 12, repsMax: 15, restSeconds: 60 },
];

export const PLAN_V2_B: PlanSlot[] = [
  {
    id: "slot-b-1",
    exerciseId: "ex-leg-press-stack",
    alternativeExerciseIds: ["ex-leg-press-plates"],
    label: "Beinpresse",
    sets: 4,
    repsMin: 8,
    repsMax: 12,
    restSeconds: 150,
  },
  { id: "slot-b-3", exerciseId: "ex-leg-curl", sets: 3, repsMin: 8, repsMax: 12, restSeconds: 120 },
  { id: "slot-b-2", exerciseId: "ex-leg-extension", sets: 3, repsMin: 10, repsMax: 15, restSeconds: 90 },
  { id: "slot-b-7", exerciseId: "ex-hip-abduction", sets: 2, repsMin: 12, repsMax: 15, restSeconds: 60 },
  { id: "slot-b-6", exerciseId: "ex-hip-adduction", sets: 2, repsMin: 12, repsMax: 15, restSeconds: 60 },
  { id: "slot-b-8", exerciseId: "ex-back-extension", sets: 2, repsMin: 10, repsMax: 12, restSeconds: 90 },
  { id: "slot-b-4", exerciseId: "ex-calf-raise", sets: 4, repsMin: 10, repsMax: 15, restSeconds: 60 },
  { id: "slot-b-5", exerciseId: "ex-crunch", sets: 3, repsMin: 12, repsMax: 15, restSeconds: 60 },
];

export const TEMPLATE_A_DESCRIPTION_V2 = "Brust, Rücken, Schultern, Nacken, Bizeps, Trizeps";
export const TEMPLATE_B_DESCRIPTION_V2 = "Beine, Rückenstrecker, Bauch";

/** Allgemeine Ausführungsregeln (Übungsbibliothek). */
export const GENERAL_RULES = [
  "Tempo: 2 Sek. hoch, 1 Sek. halten, 3 Sek. runter.",
  "Voller Bewegungsumfang, ausatmen in der Kraftphase.",
  "Sitz so einstellen, dass das Gelenk auf Höhe der Drehachse der Maschine liegt.",
  "Sätze enden meist 1–3 Wiederholungen vor dem Versagen (RIR 1–3), nur der letzte Satz bis ans Versagen.",
];

/** Ausführungshinweise je Übung. */
export const EXERCISE_CUES: Record<string, string[]> = {
  "ex-chest-press": [
    "Schulterblätter zusammen und leicht nach unten ziehen.",
    "Ellbogen ca. 45–60° vom Körper.",
    "Oben nicht ganz durchstrecken.",
  ],
  "ex-lat-pulldown": ["Ellbogen nach unten und hinten zu den Hüften führen.", "Griffe bis auf Höhe der oberen Brust.", "Kein Schwung."],
  "ex-lat-cable": ["Ellbogen nach unten und hinten zu den Hüften führen.", "Stange bis zur oberen Brust.", "Kein Schwung."],
  "ex-row": [
    "Brust ans Polster.",
    "Schulterblätter am Ende 1 Sek. zusammenziehen.",
    "Schultern nicht hochziehen.",
  ],
  "ex-shoulder-press": ["Griffe starten auf Kinnhöhe.", "Senkrecht nach oben drücken.", "Kein Hohlkreuz."],
  "ex-lateral-raise": ["Leichtes Gewicht.", "Ellbogen führen die Bewegung.", "Nicht über Schulterhöhe."],
  "ex-reverse-butterfly": ["Leichtes Gewicht.", "Ellbogen führen die Bewegung.", "Nicht über Schulterhöhe."],
  "ex-butterfly": ["Schulterblätter zurück, Brust raus.", "Kontrolliert öffnen, ohne die Schulter zu überdehnen."],
  "ex-biceps-curl": ["Oberarme fixiert.", "Volle Streckung unten.", "Oben 1 Sek. anspannen."],
  "ex-triceps-pushdown": ["Oberarme fixiert am Körper.", "Volle Streckung unten.", "Unten 1 Sek. anspannen."],
  "ex-triceps-extension": ["Oberarme fixiert.", "Volle Streckung.", "1 Sek. anspannen."],
  "ex-neck-shrug": ["Sehr leicht beginnen.", "Langsam und ohne Ruck.", "Bei Beschwerden weglassen."],
  "ex-leg-press-stack": [
    "Füsse schulterbreit.",
    "Unterer Rücken bleibt am Polster.",
    "Knie zeigen in Richtung Fussspitzen.",
    "Oben die Knie nicht durchdrücken.",
  ],
  "ex-leg-press-plates": [
    "Füsse schulterbreit.",
    "Unterer Rücken bleibt am Polster.",
    "Knie zeigen in Richtung Fussspitzen.",
    "Oben die Knie nicht durchdrücken.",
  ],
  "ex-leg-extension": ["Hüfte fixiert.", "Oben 1 Sek. anspannen.", "Gewicht nicht aufschlagen lassen."],
  "ex-leg-curl": ["Hüfte fixiert.", "Am Ende 1 Sek. anspannen.", "Gewicht nicht aufschlagen lassen."],
  "ex-hip-adduction": ["Rücken am Polster.", "Kontrolliert zusammen, 1 Sek. halten."],
  "ex-hip-abduction": ["Rücken am Polster.", "Kontrolliert auseinander, 1 Sek. halten."],
  "ex-back-extension": ["Langsam und kontrolliert.", "Nicht ins Hohlkreuz überstrecken."],
  "ex-calf-raise": ["Unten tief dehnen.", "Oben 1 Sek. halten."],
  "ex-crunch": ["Langsam einrollen, Bauch aktiv.", "Nicht mit den Armen ziehen."],
};
