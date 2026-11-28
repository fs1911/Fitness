"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Check, Timer } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, SectionTitle } from "@/components/ui/card";
import { repos } from "@/data";
import { loadWeek, toggleStep } from "@/data/mealPrepService";
import { formatClock, formatDate } from "@/domain/format";
import { aggregateItems, containersFor, cycleStart, WEEKDAY_LABELS, weekdayOf } from "@/domain/mealPrep";
import { buildSteps } from "@/domain/mealGenerator";
import { useNow } from "@/hooks/useData";
import { useQueryParam } from "@/hooks/useQueryParam";
import { cn } from "@/lib/utils";

export default function CookPage() {
  return (
    <React.Suspense fallback={<p className="py-10 text-center text-muted">Lädt …</p>}>
      <Cook />
    </React.Suspense>
  );
}

function StepTimer({ minutes }: { minutes: number }) {
  const [endsAt, setEndsAt] = React.useState<number | null>(null);
  const now = useNow(1000);
  const remaining = endsAt ? endsAt - now : 0;
  React.useEffect(() => {
    if (endsAt && remaining <= 0) {
      try {
        navigator.vibrate?.([200, 100, 200]);
      } catch {
        /* nicht unterstützt */
      }
    }
  }, [endsAt, remaining]);
  if (!endsAt) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setEndsAt(Date.now() + minutes * 60_000)}>
        <Timer aria-hidden /> {minutes} Min.
      </Button>
    );
  }
  return (
    <span role="timer" className={cn("tabular inline-flex items-center gap-1 text-sm", remaining <= 0 ? "text-accent" : "")}>
      <Timer className="size-4" aria-hidden /> {remaining <= 0 ? "fertig" : formatClock(remaining)}
      <Button size="sm" variant="ghost" onClick={() => setEndsAt(null)}>
        Stopp
      </Button>
    </span>
  );
}

function Cook() {
  const cookDate = useQueryParam("datum") ?? "";
  const data = useLiveQuery(async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cookDate)) return null;
    const w = await loadWeek(repos, cycleStart(cookDate)).catch(() => null);
    const session = w?.sessions.find((s) => s.cookDate === cookDate);
    if (!w || !session) return null;
    const meals = w.meals.filter((m) => session.coverDates.includes(m.date));
    const ingredients = await repos.food.ingredientMap();
    const progress = await repos.db.prepProgress.get(cookDate);
    return { session, meals, ingredients, done: new Set(progress?.doneSteps ?? []) };
  }, [cookDate]);

  if (data === undefined) return <p className="py-10 text-center text-muted">Lädt …</p>;
  if (data === null || data.meals.length === 0) {
    return (
      <EmptyState
        title="Keine geplanten Gerichte für diese Kochsession"
        action={
          <Button asChild>
            <Link href="/mealprep/">Zum Wochenplan</Link>
          </Button>
        }
      />
    );
  }

  const { session, meals, ingredients, done } = data;
  // Ein Gericht pro Mahlzeit, Mengen × Anzahl Tage
  const total = aggregateItems(meals);
  const oil = total.find((i) => ingredients.get(i.ingredientId)?.category === "sauce" && i.per100.fat >= 50);
  const lunch = meals.find((m) => m.slot === "mittag")?.dish;
  // Nur Gegartes gehört in die Kochsession; Rohes und Fertiges kommt am Verzehrtag frisch dazu
  const COOKED = new Set(["kochen", "ofen", "daempfen", "braten"]);
  const isCooked = (id: string) => COOKED.has(ingredients.get(id)?.cookMethod ?? "");
  const isOil = (id: string) => {
    const ing = ingredients.get(id);
    return ing?.category === "sauce" && ing.per100.fat >= 50;
  };
  const cookItems = total.filter((i) => isCooked(i.ingredientId) || isOil(i.ingredientId));
  const freshItems = total.filter((i) => !isCooked(i.ingredientId) && !isOil(i.ingredientId));
  const { steps, activeMinutes, totalMinutes } = buildSteps(cookItems, ingredients, oil?.grams ?? 0, lunch?.seasoning ?? ["Salz, Pfeffer"]);
  const containers = containersFor(session, meals);

  return (
    <div>
      <Link href="/mealprep/" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted">
        <ArrowLeft className="size-4" aria-hidden /> Meal-Prep
      </Link>
      <h1 className="text-2xl font-semibold">
        Kochen: {WEEKDAY_LABELS[weekdayOf(session.cookDate)]}, {formatDate(session.cookDate)}
      </h1>
      <p className="text-sm text-muted">
        Für {session.coverDates.map((d) => WEEKDAY_LABELS[weekdayOf(d)]).join(" und ")} · ca. {totalMinutes} Min., davon{" "}
        {activeMinutes} Min. aktiv
      </p>

      <SectionTitle>Zutaten gesamt (Rohgewicht)</SectionTitle>
      <Card className="p-3">
        <ul className="tabular space-y-0.5 text-sm">
          {total.map((i) => (
            <li key={i.ingredientId} className="flex justify-between gap-2">
              <span>{i.name}</span>
              <span className="text-muted">{i.grams} g</span>
            </li>
          ))}
        </ul>
      </Card>

      {freshItems.length > 0 && (
        <p className="mt-2 rounded-xl border border-warning/50 p-3 text-sm">
          Nicht vorkochen – am Verzehrtag frisch dazu: {freshItems.map((i) => i.name).join(", ")}.
        </p>
      )}

      <SectionTitle>Ablauf</SectionTitle>
      <ol className="space-y-2">
        {steps.map((s, idx) => {
          const isDone = done.has(idx);
          return (
            <li key={idx}>
              <Card className={cn("flex items-start gap-3 p-3", isDone && "opacity-60")}>
                <button
                  type="button"
                  aria-pressed={isDone}
                  aria-label={isDone ? `Schritt ${idx + 1} wieder öffnen` : `Schritt ${idx + 1} erledigt`}
                  onClick={() => toggleStep(repos, session.cookDate, idx)}
                  className={cn(
                    "mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-xl border",
                    isDone ? "border-accent bg-accent text-accent-foreground" : "border-border",
                  )}
                >
                  <Check className="size-5" aria-hidden />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="tabular text-xs text-muted">
                    Min. {s.startMin}–{s.startMin + s.durationMin} · {s.active ? "aktiv" : "läuft nebenher"}
                    {isDone ? " · erledigt" : ""}
                  </p>
                  <p className={cn("text-sm", isDone && "line-through")}>{s.text}</p>
                  {!s.active && s.durationMin >= 3 && <StepTimer minutes={s.durationMin} />}
                </div>
              </Card>
            </li>
          );
        })}
      </ol>

      <SectionTitle>Behälter</SectionTitle>
      <ul className="space-y-2">
        {containers.map((c) => (
          <li key={c.label}>
            <Card className="p-3">
              <p className="font-medium">{c.label}</p>
              <p className="text-sm text-muted">{c.dishName}</p>
              <p className="tabular mt-1 text-sm">
                {c.items
                  .filter((i) => isCooked(i.ingredientId) || isOil(i.ingredientId))
                  .map((i) => `${i.name} ${i.grams} g`)
                  .join(" · ") || "nichts Vorgekochtes"}
              </p>
              {c.items.some((i) => !isCooked(i.ingredientId) && !isOil(i.ingredientId)) && (
                <p className="tabular mt-1 text-xs text-muted">
                  Frisch dazu:{" "}
                  {c.items
                    .filter((i) => !isCooked(i.ingredientId) && !isOil(i.ingredientId))
                    .map((i) => `${i.name} ${i.grams} g`)
                    .join(" · ")}
                </p>
              )}
            </Card>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Gekochtes rasch abkühlen und im Kühlschrank lagern. Rohes Gemüse und „frisch besser“-Zutaten am Verzehrtag
        zubereiten. Aufwärmen, bis alles durchgehend heiss ist.
      </p>
    </div>
  );
}
