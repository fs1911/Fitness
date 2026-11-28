"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Sparkles } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { repos } from "@/data";
import { planMeal } from "@/data/nutritionService";
import { computeTargets } from "@/domain/energy";
import { formatDate, toDateInputValue } from "@/domain/format";
import type { UserProfile } from "@/domain/types";
import type { MealSlot as FoodSlot } from "@/domain/food";
import { DishCard } from "./DishCard";

function MealSlotView({ date, slot, name, time, profile }: { date: string; slot: FoodSlot; name: string; time: string; profile: UserProfile }) {
  const data = useLiveQuery(async () => {
    const entry = await repos.food.planEntry(date, slot);
    const dish = entry ? await repos.food.getDish(entry.dishId) : undefined;
    return { entry: entry ?? null, dish: dish ?? null };
  }, [date, slot]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const m = computeTargets(profile).meals.find((x) => x.id === slot)!;
  const target = { kcal: m.kcal, protein: m.proteinG, carbs: m.carbsG, fat: m.fatG };

  async function run(mode: "regel" | "vorlage") {
    setBusy(true);
    setError(null);
    try {
      await planMeal(repos, date, slot, mode);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erzeugen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;
  const title = `${name} · ${time} · Ziel ${m.kcal} kcal / ${m.proteinG} g Protein`;
  return (
    <section aria-label={name}>
      {data.entry && data.dish ? (
        <DishCard
          title={title}
          dish={data.dish}
          entry={data.entry}
          target={target}
          busy={busy}
          onSwap={() => run("regel")}
          onTemplate={slot === "abend" ? () => run("vorlage") : undefined}
        />
      ) : (
        <Card>
          <p className="text-sm text-muted">{title}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Button variant="primary" disabled={busy} onClick={() => run("regel")}>
              <Sparkles aria-hidden /> Gericht vorschlagen
            </Button>
            {slot === "abend" && (
              <Button disabled={busy} onClick={() => run("vorlage")}>
                Abend-Standardvorlage
              </Button>
            )}
          </div>
        </Card>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

/** Mittag und Abend für heute (Wochenplanung folgt mit dem Meal-Prep-Planer). */
export function TodayMeals({ profile }: { profile: UserProfile }) {
  const date = toDateInputValue(new Date());
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Heute, {formatDate(new Date())}</p>
      {profile.meals.map((meal) => (
        <MealSlotView key={meal.id} date={date} slot={meal.id} name={meal.name} time={meal.time} profile={profile} />
      ))}
      <p className="text-xs text-muted">
        Vorschläge entstehen nur aus deiner Lieblingsliste; Zutaten auf der Ausschlussliste kommen nie vor. Makros werden aus
        der Zutatendatenbank berechnet (Richtwerte).
      </p>
    </div>
  );
}
