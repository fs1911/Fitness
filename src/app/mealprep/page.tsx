"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, ChefHat, Lock, RefreshCw, ShoppingCart, Sparkles } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { FreestyleCard } from "@/components/mealprep/FreestyleCard";
import { RhythmSettings } from "@/components/mealprep/RhythmSettings";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, SectionTitle } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { repos } from "@/data";
import { loadWeek, planSessionSlot, planWeek } from "@/data/mealPrepService";
import { ProfileMissingError } from "@/data/nutritionService";
import { formatDate, formatNumber } from "@/domain/format";
import type { MealSlot } from "@/domain/food";
import { addDays, cycleStart, dayCheck, WEEKDAY_LABELS, weekdayOf } from "@/domain/mealPrep";

export default function MealPrepPage() {
  // Freitag/Samstag: Planung für den nächsten Zyklus (Kochen am Sonntag) vorauswählen
  const [offset, setOffset] = React.useState<"0" | "1">(() => (new Date().getDay() >= 5 ? "1" : "0"));
  const weekStart = addDays(cycleStart(new Date()), offset === "1" ? 7 : 0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const week = useLiveQuery(async () => {
    try {
      return { ok: true as const, data: await loadWeek(repos, weekStart) };
    } catch (e) {
      return { ok: false as const, missingProfile: e instanceof ProfileMissingError };
    }
  }, [weekStart]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler beim Planen.");
    } finally {
      setBusy(false);
    }
  }

  if (!week) return <p className="py-10 text-center text-muted">Lädt …</p>;
  if (!week.ok) {
    return (
      <EmptyState
        title="Zuerst das Ernährungsprofil erfassen"
        action={
          <Button asChild variant="primary">
            <Link href="/ernaehrung/">Zur Ernährung</Link>
          </Button>
        }
      >
        Der Wochenplan braucht deine Kalorien- und Makroziele.
      </EmptyState>
    );
  }
  const w = week.data;
  const planned = w.meals.length > 0;

  return (
    <div>
      <h1 className="mb-3 text-2xl font-semibold">Meal-Prep</h1>
      <Segmented
        label="Woche wählen"
        value={offset}
        onChange={setOffset}
        options={[
          { value: "0", label: "Diese Woche" },
          { value: "1", label: "Nächste Woche" },
        ]}
      />
      <p className="mt-2 text-sm text-muted">
        Zyklus {formatDate(w.weekStart)} – {formatDate(addDays(w.weekStart, 6))} (startet jeden Sonntag)
      </p>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button variant="primary" disabled={busy} onClick={() => run(() => planWeek(repos, w.weekStart))}>
          <Sparkles aria-hidden /> {planned ? "Woche neu planen (Gesperrtes bleibt)" : "Woche planen"}
        </Button>
        <Button asChild disabled={!planned}>
          <Link href={`/mealprep/einkauf/?woche=${w.weekStart}`}>
            <ShoppingCart aria-hidden /> Einkaufsliste
          </Link>
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}

      <SectionTitle>Kochsessions</SectionTitle>
      <ul className="space-y-3">
        {w.sessions.map((s) => {
          const meals = w.meals.filter((m) => s.coverDates.includes(m.date));
          const names = [...new Set(meals.map((m) => m.dish.name))];
          return (
            <li key={s.cookDate}>
              <Card>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {WEEKDAY_LABELS[weekdayOf(s.cookDate)]}, {formatDate(s.cookDate)} kochen
                    </p>
                    <p className="text-sm text-muted">
                      für {s.coverDates.map((d) => WEEKDAY_LABELS[weekdayOf(d)]).join(" und ")} ·{" "}
                      {s.coverDates.length === 1 ? "einfache Mengen" : `${s.coverDates.length}-fache Mengen`}
                    </p>
                  </div>
                  {meals.length > 0 && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/mealprep/kochen/?datum=${s.cookDate}`}>
                        <ChefHat aria-hidden /> Kochen
                      </Link>
                    </Button>
                  )}
                </div>
                {names.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-sm">
                    {(["mittag", "abend"] as MealSlot[]).map((slot) => {
                      const m = meals.find((x) => x.slot === slot);
                      if (!m) return null;
                      const allLocked = s.coverDates.every((d) => w.locked.has(`${d}|${slot}`));
                      return (
                        <li key={slot} className="flex items-center justify-between gap-2">
                          <span className="min-w-0">
                            <span className="text-muted">{slot === "mittag" ? "Mittag" : "Abend"}: </span>
                            {m.dish.name}
                            {!m.dish.mealPrepOk && s.coverDates.length > 1 && (
                              <Badge tone="warning" className="ml-1">
                                frisch besser – Rohes am Tag selbst schneiden
                              </Badge>
                            )}
                            {allLocked && (
                              <Badge tone="accent" className="ml-1">
                                <Lock aria-hidden /> gesperrt
                              </Badge>
                            )}
                          </span>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            disabled={busy || allLocked}
                            aria-label={`${slot === "mittag" ? "Mittag" : "Abend"} dieser Kochsession tauschen`}
                            onClick={() => run(() => planSessionSlot(repos, s, slot, Date.now()))}
                          >
                            <RefreshCw />
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted">Noch nicht geplant.</p>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      <SectionTitle>Tage</SectionTitle>
      <ul className="space-y-2">
        {Array.from({ length: 7 }, (_, i) => addDays(w.weekStart, i)).map((date) => {
          if (w.freestyle.includes(date)) {
            return (
              <li key={date}>
                <FreestyleCard date={date} dayTargetKcal={w.dayTarget.kcal} />
              </li>
            );
          }
          const meals = w.meals.filter((m) => m.date === date);
          const check = dayCheck(date, w.meals, w.dayTarget);
          return (
            <li key={date}>
              <Card className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">
                    {WEEKDAY_LABELS[weekdayOf(date)]}, {formatDate(date)}
                  </p>
                  {meals.length > 0 &&
                    (check.warn ? (
                      <Badge tone="warning">
                        <AlertTriangle aria-hidden /> &gt; 5 % Abweichung
                      </Badge>
                    ) : (
                      <Badge tone="success">✓ im Ziel</Badge>
                    ))}
                </div>
                {meals.length === 0 ? (
                  <p className="text-sm text-muted">Noch kein Gericht geplant.</p>
                ) : (
                  <>
                    <p className="tabular mt-1 text-sm">
                      {formatNumber(check.macros.kcal)} / {formatNumber(w.dayTarget.kcal)} kcal · P {check.macros.protein}/
                      {w.dayTarget.protein} g · KH {check.macros.carbs}/{w.dayTarget.carbs} g · F {check.macros.fat}/
                      {w.dayTarget.fat} g
                    </p>
                    <ul className="mt-1 text-sm text-muted">
                      {meals.map((m) => (
                        <li key={m.slot}>
                          {m.slot === "mittag" ? "Mittag" : "Abend"}: {m.dish.name}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      <SectionTitle>Rhythmus</SectionTitle>
      <RhythmSettings />
    </div>
  );
}
