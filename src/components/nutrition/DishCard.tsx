"use client";
import { Clock, Lock, LockOpen, Minus, Plus, RefreshCw, Snowflake, Star } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { repos } from "@/data";
import { formatNumber } from "@/domain/format";
import { macrosOf, type Dish, type MealPlanEntry } from "@/domain/food";
import { deviationOf, scaleItems, TOLERANCE, type MealTargets } from "@/domain/mealGenerator";
import { cn } from "@/lib/utils";

function DevValue({ label, actual, target, unit }: { label: string; actual: number; target: number; unit: string }) {
  const dev = target === 0 ? 0 : (actual - target) / target;
  const ok = Math.abs(dev) <= TOLERANCE;
  const pct = Math.round(dev * 100);
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="tabular font-semibold">
        {formatNumber(actual)} {unit}
      </p>
      <p className={cn("tabular text-xs", ok ? "text-success" : "text-warning")}>
        {ok ? "✓" : "⚠"} {pct > 0 ? "+" : ""}
        {pct} % <span className="sr-only">gegenüber Ziel {target}</span>
      </p>
    </div>
  );
}

/** Gericht mit Makrovergleich, Zutaten (Rohgewichte), Würzvorschlag, Schritten und Aktionen. */
export function DishCard({
  title,
  dish,
  entry,
  target,
  onSwap,
  onTemplate,
  busy,
}: {
  title: string;
  dish: Dish;
  entry: MealPlanEntry;
  target: MealTargets;
  onSwap: () => void;
  onTemplate?: () => void;
  busy: boolean;
}) {
  const items = scaleItems(dish.items, entry.portionFactor);
  const m = macrosOf(items);
  const dev = deviationOf(m, target);
  const allOk = Object.values(dev).every((v) => Math.abs(v) <= TOLERANCE);

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-muted">{title}</p>
          <h3 className="text-lg font-semibold leading-tight">{dish.name}</h3>
          <div className="mt-1 flex flex-wrap gap-1">
            <Badge>
              <Clock aria-hidden /> {dish.activeMinutes} Min. aktiv · {dish.totalMinutes} Min. total
            </Badge>
            {dish.mealPrepOk ? (
              <Badge tone="success">
                <Snowflake aria-hidden /> meal-prep-tauglich · {dish.shelfLifeDays} Tage
              </Badge>
            ) : (
              <Badge tone="warning">frisch besser</Badge>
            )}
            {entry.locked && (
              <Badge tone="accent">
                <Lock aria-hidden /> gesperrt
              </Badge>
            )}
          </div>
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-pressed={dish.favorite}
          aria-label={dish.favorite ? "Aus Favoriten entfernen" : "Als Favorit speichern"}
          onClick={() => repos.food.toggleDishFavorite(dish.id)}
          className={dish.favorite ? "text-warning" : "text-muted"}
        >
          <Star className={dish.favorite ? "fill-current" : ""} />
        </Button>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2">
        <DevValue label="kcal" actual={m.kcal} target={target.kcal} unit="" />
        <DevValue label="Protein" actual={m.protein} target={target.protein} unit="g" />
        <DevValue label="KH" actual={m.carbs} target={target.carbs} unit="g" />
        <DevValue label="Fett" actual={m.fat} target={target.fat} unit="g" />
      </div>
      {!allOk && (
        <p className="mt-1 text-xs text-warning" role="status">
          Mehr als 5 % Abweichung bei mindestens einem Wert{entry.portionFactor !== 1 ? " (Portion angepasst)" : ""}.
        </p>
      )}

      <h4 className="mt-3 text-sm font-semibold">Zutaten (Rohgewicht)</h4>
      <ul className="tabular mt-1 space-y-0.5 text-sm">
        {items.map((i) => (
          <li key={i.ingredientId} className="flex justify-between gap-2">
            <span>{i.name}</span>
            <span className="text-muted">{i.grams} g</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm">
        <span className="text-muted">Würzen: </span>
        {dish.seasoning.join(", ")}
      </p>

      <details className="mt-2 rounded-lg border border-border px-3 py-1 text-sm">
        <summary className="flex min-h-10 cursor-pointer items-center text-muted">Zubereitung</summary>
        <ol className="mb-2 space-y-1.5">
          {dish.steps.map((s, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="tabular w-16 shrink-0 text-xs text-muted">
                {s.startMin}–{s.startMin + s.durationMin} Min.
              </span>
              <span>
                {s.text} {!s.active && <span className="text-xs text-muted">(läuft nebenher)</span>}
              </span>
            </li>
          ))}
        </ol>
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Portion anpassen">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Portion verkleinern"
            disabled={entry.portionFactor <= 0.8}
            onClick={() => repos.food.setPortion(entry.date, entry.slot, entry.portionFactor - 0.05)}
          >
            <Minus />
          </Button>
          <span className="tabular w-14 text-center text-sm">{Math.round(entry.portionFactor * 100)} %</span>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Portion vergrössern"
            disabled={entry.portionFactor >= 1.2}
            onClick={() => repos.food.setPortion(entry.date, entry.slot, entry.portionFactor + 0.05)}
          >
            <Plus />
          </Button>
        </div>
        <Button size="sm" onClick={() => repos.food.setLocked(entry.date, entry.slot, !entry.locked)}>
          {entry.locked ? <LockOpen aria-hidden /> : <Lock aria-hidden />} {entry.locked ? "Entsperren" : "Behalten"}
        </Button>
        <Button size="sm" disabled={entry.locked || busy} onClick={onSwap}>
          <RefreshCw aria-hidden /> Tauschen
        </Button>
        {onTemplate && (
          <Button size="sm" variant="ghost" disabled={entry.locked || busy} onClick={onTemplate}>
            Vorlage
          </Button>
        )}
      </div>
    </Card>
  );
}
