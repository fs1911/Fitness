"use client";
import * as React from "react";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { repos } from "@/data";
import { parseWeight } from "@/domain/parse";
import { DEFAULT_DELOAD_AFTER_WEEKS, DEFAULT_INCREMENT_KG, DEFAULT_WEEK_PLAN, programPhase } from "@/domain/program";
import { DAY_PLAN_LABELS, PROGRAM_PHASE_LABELS, type DayPlan, type UserSettings } from "@/domain/types";

// Anzeige ab Montag; Speicherindex 0 = Sonntag
const DAYS: { idx: number; label: string }[] = [
  { idx: 1, label: "Montag" },
  { idx: 2, label: "Dienstag" },
  { idx: 3, label: "Mittwoch" },
  { idx: 4, label: "Donnerstag" },
  { idx: 5, label: "Freitag" },
  { idx: 6, label: "Samstag" },
  { idx: 0, label: "Sonntag" },
];

/** Wochenplan, Programmstart, Deload-Rhythmus und Standard-Gewichtsstufe. */
export function ProgramSettings({ settings }: { settings: UserSettings }) {
  const plan = settings.weekPlan ?? DEFAULT_WEEK_PLAN;
  const [incStr, setIncStr] = React.useState(String(settings.defaultIncrementKg ?? DEFAULT_INCREMENT_KG));
  const [error, setError] = React.useState<string | null>(null);
  const phase = programPhase(settings.programStartDate, settings.deloadAfterWeeks);

  return (
    <Card className="space-y-3">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-muted">Wochenplan</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DAYS.map((d) => (
            <Field key={d.idx} label={d.label} htmlFor={`day-${d.idx}`}>
              <Select
                id={`day-${d.idx}`}
                value={plan[d.idx]}
                onChange={(e) => {
                  const next = [...plan];
                  next[d.idx] = e.target.value as DayPlan;
                  void repos.settings.update({ weekPlan: next });
                }}
              >
                {(Object.keys(DAY_PLAN_LABELS) as DayPlan[]).map((p) => (
                  <option key={p} value={p}>
                    {DAY_PLAN_LABELS[p]}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">Der Plan ist nur ein Vorschlag – Training A oder B lässt sich jederzeit frei starten.</p>
      </fieldset>

      <div className="grid grid-cols-2 gap-2">
        <Field label="Programmstart" htmlFor="program-start" hint="Wochen 1–2: je ein Satz weniger.">
          <Input
            id="program-start"
            type="date"
            value={settings.programStartDate ?? ""}
            onChange={(e) => repos.settings.update({ programStartDate: e.target.value || undefined })}
          />
        </Field>
        <Field label="Deload nach" htmlFor="deload-weeks">
          <Select
            id="deload-weeks"
            value={String(settings.deloadAfterWeeks ?? DEFAULT_DELOAD_AFTER_WEEKS)}
            onChange={(e) => repos.settings.update({ deloadAfterWeeks: Number(e.target.value) })}
          >
            {[6, 7, 8].map((w) => (
              <option key={w} value={w}>
                {w} Wochen
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {phase && (
        <p className="text-sm">
          Aktuell: Woche {phase.week} – {PROGRAM_PHASE_LABELS[phase.phase]}
        </p>
      )}

      <Field
        label="Standard-Gewichtsstufe (kg)"
        htmlFor="default-inc"
        hint="Für Progressionsvorschläge, wenn beim Gerät keine Abstufung hinterlegt ist."
        error={error}
      >
        <Input
          id="default-inc"
          inputMode="decimal"
          value={incStr}
          onChange={(e) => setIncStr(e.target.value)}
          onBlur={async () => {
            const r = parseWeight(incStr);
            if (!r.ok || r.value === null || r.value <= 0) return setError("Bitte eine positive Zahl eingeben.");
            setError(null);
            await repos.settings.update({ defaultIncrementKg: r.value });
          }}
        />
      </Field>
    </Card>
  );
}
