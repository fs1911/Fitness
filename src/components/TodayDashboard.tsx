"use client";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import * as React from "react";
import { Card } from "@/components/ui/card";
import { db, repos } from "@/data";
import { movingAverage, trendPerWeek } from "@/domain/bodyProgress";
import { computeTargets } from "@/domain/energy";
import { formatNumber, startOfWeek, toDateInputValue } from "@/domain/format";
import { macrosOf } from "@/domain/food";
import { scaleItems } from "@/domain/mealGenerator";
import { plannedFor, plannedTrainingsPerWeek, weeklyVolumeByMuscle } from "@/domain/program";
import { DAY_PLAN_LABELS } from "@/domain/types";

/** Dashboard: Heute (Training, Mahlzeiten, Gewicht), Woche (Trainings, Kalorien, Cardio), Trend (Gewicht, Kraft, Taille). */
export function TodayDashboard() {
  const data = useLiveQuery(async () => {
    const today = toDateInputValue(new Date());
    const [settings, profile, sessions, weights, measurements] = await Promise.all([
      repos.settings.get(),
      repos.profile.get(),
      db.sessions.toArray(),
      repos.body.weights(),
      repos.body.measurements(),
    ]);
    const mealsToday = [];
    for (const slot of ["mittag", "abend"] as const) {
      const e = await repos.food.planEntry(today, slot);
      const d = e ? await repos.food.getDish(e.dishId) : undefined;
      if (e && d) mealsToday.push({ slot, name: d.name, kcal: macrosOf(scaleItems(d.items, e.portionFactor)).kcal });
    }
    const weekStart = startOfWeek();
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const lastWeekStart = new Date(weekStart);
    lastWeekStart.setDate(lastWeekStart.getDate() - 7);
    const completed = sessions.filter((s) => s.status === "completed");
    const done = completed.filter((s) => new Date(s.startedAt) >= weekStart).length;
    const [ses, sets] = await Promise.all([db.sessionExercises.toArray(), db.sets.toArray()]);
    const setsThis = weeklyVolumeByMuscle(sessions, ses, sets, weekStart, weekEnd).reduce((s, r) => s + r.workingSets, 0);
    const setsLast = weeklyVolumeByMuscle(sessions, ses, sets, lastWeekStart, weekStart).reduce((s, r) => s + r.workingSets, 0);
    const cardio = await repos.cardio.week(weekStart);
    const trainedToday = completed.some((s) => toDateInputValue(new Date(s.startedAt)) === today);
    return {
      today,
      plan: plannedFor(settings.weekPlan),
      perWeek: plannedTrainingsPerWeek(settings.weekPlan),
      done,
      trainedToday,
      cardio,
      setsThis,
      setsLast,
      targets: profile ? computeTargets(profile) : null,
      mealsToday,
      weights: weights.map((w) => ({ date: w.id, kg: w.kg })),
      waist: measurements.filter((m) => m.waistCm !== undefined).slice(-2),
    };
  }, []);
  if (!data) return null;

  const weightToday = data.weights.find((w) => w.date === data.today);
  const avg = data.weights.length ? movingAverage(data.weights).at(-1)!.avg : null;
  const trend = trendPerWeek(data.weights.slice(-28));
  const mealKcal = data.mealsToday.reduce((s, m) => s + m.kcal, 0);
  const waistDelta =
    data.waist.length === 2 ? Math.round((data.waist[1].waistCm! - data.waist[0].waistCm!) * 10) / 10 : null;

  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      <Card className="p-3">
        <h2 className="text-sm font-semibold text-muted">Heute</h2>
        <p className="mt-1 font-medium">
          {DAY_PLAN_LABELS[data.plan]} {data.trainedToday ? "· ✓ erledigt" : ""}
        </p>
        {data.mealsToday.length > 0 ? (
          <ul className="mt-1 text-sm">
            {data.mealsToday.map((m) => (
              <li key={m.slot} className="truncate">
                {m.slot === "mittag" ? "Mittag" : "Abend"}: {m.name}
              </li>
            ))}
            <li className="tabular text-xs text-muted">
              {formatNumber(mealKcal)}
              {data.targets ? ` / ${formatNumber(data.targets.day.kcal)}` : ""} kcal geplant
            </li>
          </ul>
        ) : (
          <Link href="/ernaehrung/" className="mt-1 block text-sm text-accent">
            Mahlzeiten planen
          </Link>
        )}
        <p className="mt-1 text-sm">
          Gewicht:{" "}
          {weightToday ? (
            <span className="tabular">{formatNumber(weightToday.kg)} kg ✓</span>
          ) : (
            <Link href="/fortschritt/" className="text-accent">
              noch nicht erfasst
            </Link>
          )}
        </p>
      </Card>
      <Card className="p-3">
        <h2 className="text-sm font-semibold text-muted">Woche</h2>
        <p className="mt-1 font-medium">
          Trainings {data.done} / {data.perWeek}
        </p>
        <p className="tabular text-sm">Arbeitssätze: {data.setsThis}</p>
        {data.targets && <p className="tabular text-sm">Ziel: {formatNumber(data.targets.day.kcal)} kcal/Tag</p>}
        <Link href="/cardio/" className="tabular block text-sm">
          {data.cardio
            ? `Zone 2: ${data.cardio.zone2Sessions} / ${data.cardio.zone2Target} · ${data.cardio.totalMinutes} Min. Cardio`
            : "Cardio erfassen"}
        </Link>
        {data.cardio?.avgSteps != null && (
          <p className="tabular text-xs text-muted">Ø {formatNumber(data.cardio.avgSteps)} Schritte/Tag</p>
        )}
      </Card>
      <Card className="p-3">
        <h2 className="text-sm font-semibold text-muted">Trend</h2>
        <p className="tabular mt-1 text-sm">
          Gewicht Ø 7 Tage: {avg === null ? "–" : `${formatNumber(avg)} kg`}
          {trend !== null ? ` (${trend > 0 ? "+" : "−"}${formatNumber(Math.abs(trend))} kg/Wo.)` : ""}
        </p>
        <p className="tabular text-sm">
          Kraft: {data.setsThis} Arbeitssätze (Vorwoche {data.setsLast})
        </p>
        <p className="tabular text-sm">
          Taille: {waistDelta === null ? "–" : `${waistDelta > 0 ? "+" : "−"}${formatNumber(Math.abs(waistDelta))} cm seit letzter Messung`}
        </p>
      </Card>
    </div>
  );
}
