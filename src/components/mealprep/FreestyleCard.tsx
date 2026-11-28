"use client";
import { useLiveQuery } from "dexie-react-hooks";
import * as React from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { repos } from "@/data";
import { saveFreestyle } from "@/data/mealPrepService";
import { formatDate, formatNumber } from "@/domain/format";
import { freestyleKcal, WEEKDAY_LABELS, weekdayOf, type FreestyleLevel } from "@/domain/mealPrep";
import { parseNumber } from "@/domain/parse";

type Choice = FreestyleLevel | "keine";

/** Freestyle-Tag: keine geplanten Mahlzeiten, optionales Schnell-Log. */
export function FreestyleCard({ date, dayTargetKcal }: { date: string; dayTargetKcal: number }) {
  const log = useLiveQuery(async () => (await repos.db.freestyleLogs.get(date)) ?? null, [date]);
  const [kcal, setKcal] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  if (log === undefined) return null;
  const value: Choice = log?.level ?? "keine";
  const estimate = freestyleKcal(dayTargetKcal, log ?? undefined);

  return (
    <Card className="border-dashed p-3">
      <p className="font-medium">
        {WEEKDAY_LABELS[weekdayOf(date)]}, {formatDate(date)} · Freestyle
      </p>
      <p className="text-xs text-muted">
        Keine geplanten Mahlzeiten, Training unverändert. Schnell-Log optional – ohne Eintrag rechnet die App mit dem
        Tagesziel. Freestyle-Tage können die Wirkung verringern.
      </p>
      <Segmented
        label={`Schnell-Log ${formatDate(date)}`}
        className="mt-2"
        value={value}
        onChange={async (v) => {
          setError(null);
          if (v === "keine") return void saveFreestyle(repos, date, null);
          if (v === "frei") return; // erst nach kcal-Eingabe speichern
          await saveFreestyle(repos, date, { level: v });
        }}
        options={[
          { value: "keine", label: "–" },
          { value: "leicht", label: "leicht" },
          { value: "normal", label: "normal" },
          { value: "schwer", label: "schwer" },
          { value: "frei", label: "kcal" },
        ]}
      />
      <form
        className="mt-2 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const n = parseNumber(kcal);
          try {
            await saveFreestyle(repos, date, { level: "frei", kcal: n ?? undefined });
            setError(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Fehler");
          }
        }}
      >
        <label htmlFor={`fs-${date}`} className="sr-only">
          Geschätzte kcal
        </label>
        <Input id={`fs-${date}`} inputMode="numeric" placeholder="geschätzte kcal" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        <button type="submit" className="rounded-xl border border-border px-3 text-sm">
          Speichern
        </button>
      </form>
      <p className="tabular mt-1 text-sm">Gerechnet mit ca. {formatNumber(estimate)} kcal</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}
