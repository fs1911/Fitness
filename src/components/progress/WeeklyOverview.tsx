"use client";
import { useLiveQuery } from "dexie-react-hooks";
import * as React from "react";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { db } from "@/data";
import { formatDate, formatNumber, startOfWeek } from "@/domain/format";
import { plannedTrainingsPerWeek, trainingStreak, weeklyVolumeByMuscle } from "@/domain/program";
import { MUSCLE_GROUP_LABELS } from "@/domain/types";
import { useSettings } from "@/hooks/useData";

/** Wochenvolumen pro Muskelgruppe (Arbeitssätze und kg × Wdh.) und Streak. */
export function WeeklyOverview() {
  const [offset, setOffset] = React.useState<"0" | "1">("0");
  const settings = useSettings();
  const data = useLiveQuery(async () => {
    const [sessions, ses, sets] = await Promise.all([db.sessions.toArray(), db.sessionExercises.toArray(), db.sets.toArray()]);
    return { sessions, ses, sets };
  }, []);
  if (!data || !settings) return null;

  const from = startOfWeek();
  from.setDate(from.getDate() - (offset === "1" ? 7 : 0));
  const to = new Date(from);
  to.setDate(to.getDate() + 7);
  const rows = weeklyVolumeByMuscle(data.sessions, data.ses, data.sets, from, to);
  const done = data.sessions.filter((s) => s.status === "completed");
  const inWeek = done.filter((s) => new Date(s.startedAt) >= from && new Date(s.startedAt) < to).length;
  const perWeek = plannedTrainingsPerWeek(settings.weekPlan);
  const streak = trainingStreak(
    done.map((s) => s.startedAt),
    perWeek,
  );

  return (
    <Card className="mb-4 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Woche ab {formatDate(from)}</h2>
        <Segmented
          label="Woche wählen"
          value={offset}
          onChange={setOffset}
          className="w-48"
          options={[
            { value: "0", label: "Diese" },
            { value: "1", label: "Letzte" },
          ]}
        />
      </div>
      <p className="mt-1 text-sm">
        {inWeek} von {perWeek} geplanten Trainings · Streak: {streak} Woche{streak === 1 ? "" : "n"}
      </p>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Noch keine abgeschlossenen Arbeitssätze in dieser Woche.</p>
      ) : (
        <table className="tabular mt-2 w-full text-sm">
          <caption className="sr-only">Arbeitssätze und Volumen pro Muskelgruppe</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-medium">Muskelgruppe</th>
              <th className="py-1 font-medium">Arbeitssätze</th>
              <th className="py-1 font-medium">Volumen</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.muscleGroup} className="border-t border-border">
                <td className="py-1.5">{MUSCLE_GROUP_LABELS[r.muscleGroup]}</td>
                <td className="py-1.5">{r.workingSets}</td>
                <td className="py-1.5">{formatNumber(Math.round(r.volume))} kg</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-2 text-xs text-muted">
        Nur abgeschlossene Arbeitssätze aus abgeschlossenen Einheiten. Volumen = Σ Gewicht × Wdh. – zwischen Geräten nur grob
        vergleichbar. Streak = Wochen in Folge mit allen geplanten Trainings.
      </p>
    </Card>
  );
}
