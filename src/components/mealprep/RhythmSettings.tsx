"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { repos } from "@/data";
import { DEFAULT_PREP_SESSIONS, WEEKDAY_LABELS, WEEKDAY_SHORT, type PrepSessionConfig } from "@/domain/mealPrep";
import { useSettings } from "@/hooks/useData";

/** Kochtage und abgedeckte Verzehrtage konfigurieren; Abend aus Vorlage oder Generator. */
export function RhythmSettings() {
  const settings = useSettings();
  const [error, setError] = React.useState<string | null>(null);
  if (!settings) return null;
  const sessions = settings.prepSessions ?? DEFAULT_PREP_SESSIONS;

  async function save(next: PrepSessionConfig[]) {
    try {
      await repos.settings.update({ prepSessions: next });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    }
  }

  return (
    <Card className="space-y-3">
      {sessions.map((s, idx) => (
        <fieldset key={idx} className="rounded-xl border border-border p-2">
          <legend className="px-1 text-sm text-muted">Kochsession {idx + 1}</legend>
          <div className="flex items-center gap-2">
            <label htmlFor={`cook-${idx}`} className="text-sm">
              Kochen am
            </label>
            <Select
              id={`cook-${idx}`}
              className="w-40"
              value={s.cookWeekday}
              onChange={(e) => save(sessions.map((x, i) => (i === idx ? { ...x, cookWeekday: Number(e.target.value) } : x)))}
            >
              {WEEKDAY_LABELS.map((l, w) => (
                <option key={w} value={w}>
                  {l}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="ghost" onClick={() => save(sessions.filter((_, i) => i !== idx))}>
              Entfernen
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label={`Verzehrtage Kochsession ${idx + 1}`}>
            {WEEKDAY_SHORT.map((l, w) => {
              const on = s.coversWeekdays.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  aria-pressed={on}
                  className={`min-h-10 min-w-10 rounded-lg border px-2 text-sm ${on ? "border-accent bg-accent text-accent-foreground" : "border-border text-muted"}`}
                  onClick={() =>
                    save(
                      sessions.map((x, i) =>
                        i === idx
                          ? { ...x, coversWeekdays: on ? x.coversWeekdays.filter((d) => d !== w) : [...x.coversWeekdays, w].sort() }
                          : x,
                      ),
                    )
                  }
                >
                  {l}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => save([...sessions, { cookWeekday: 6, coversWeekdays: [] }])}>
          Kochsession hinzufügen
        </Button>
        <Button size="sm" variant="ghost" onClick={() => save(DEFAULT_PREP_SESSIONS)}>
          Standard (So → Mo/Di, Di → Mi/Do, Do → Fr)
        </Button>
      </div>
      <p className="text-xs text-muted">Tage ohne Kochsession sind Freestyle-Tage (keine Mahlzeiten, keine Einkaufspositionen).</p>
      <div>
        <p className="mb-1 text-sm text-muted">Abendessen in der Wochenplanung</p>
        <Segmented
          label="Abendessen"
          value={settings.dinnerMode ?? "vorlage"}
          onChange={(v) => repos.settings.update({ dinnerMode: v })}
          options={[
            { value: "vorlage", label: "Standardvorlage" },
            { value: "generator", label: "Generator" },
          ]}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}
