"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { repos } from "@/data";
import { ACTIVITY_FACTORS, DEFAULT_MEALS } from "@/domain/energy";
import { parseNumber } from "@/domain/parse";
import type { UserProfile } from "@/domain/types";

type Draft = Record<
  "birthYear" | "heightCm" | "weightKg" | "goalWeightKg" | "deficitPct" | "proteinPerKgGoal" | "fatMinG" | "fatMaxG" | "lunchKcal" | "lunchProtein" | "lunchTime" | "dinnerTime",
  string
> & { sex: "m" | "w"; activityFactor: string };

/** Startwerte aus der Vorgabe des Nutzers (privates Repository), im Formular änderbar. */
const START_VALUES = { birthYear: 1992, heightCm: 195, weightKg: 162, goalWeightKg: 100, proteinPerKgGoal: 2.1 };

function toDraft(p?: UserProfile): Draft {
  const lunch = p?.meals.find((m) => m.id === "mittag") ?? DEFAULT_MEALS[0];
  const dinner = p?.meals.find((m) => m.id === "abend") ?? DEFAULT_MEALS[1];
  return {
    sex: p?.sex ?? "m",
    birthYear: String(p?.birthYear ?? START_VALUES.birthYear),
    heightCm: String(p?.heightCm ?? START_VALUES.heightCm),
    weightKg: String(p?.weightKg ?? START_VALUES.weightKg),
    goalWeightKg: String(p?.goalWeightKg ?? START_VALUES.goalWeightKg),
    activityFactor: String(p?.activityFactor ?? 1.45),
    deficitPct: String(p?.deficitPct ?? 20),
    proteinPerKgGoal: String(p?.proteinPerKgGoal ?? START_VALUES.proteinPerKgGoal),
    fatMinG: String(p?.fatMinG ?? 70),
    fatMaxG: String(p?.fatMaxG ?? 90),
    lunchKcal: String(lunch.kcalSharePct),
    lunchProtein: String(lunch.proteinSharePct),
    lunchTime: lunch.time,
    dinnerTime: dinner.time,
  };
}

/** Profil erfassen/bearbeiten. Werte bleiben auf dem Gerät (bzw. später im eigenen Konto). */
export function ProfileForm({ profile, onSaved }: { profile?: UserProfile; onSaved?: () => void }) {
  const [d, setD] = React.useState<Draft>(() => toDraft(profile));
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setD((x) => ({ ...x, [k]: e.target.value }));

  function num(label: string, v: string): number {
    const n = parseNumber(v);
    if (n === null) throw new Error(`${label}: bitte eine Zahl eingeben.`);
    return n;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const lunchKcal = num("Kalorienanteil Mittag", d.lunchKcal);
      const lunchProtein = num("Proteinanteil Mittag", d.lunchProtein);
      await repos.profile.save({
        sex: d.sex,
        birthYear: Math.round(num("Geburtsjahr", d.birthYear)),
        heightCm: num("Grösse", d.heightCm),
        weightKg: num("Gewicht", d.weightKg),
        goalWeightKg: num("Zielgewicht", d.goalWeightKg),
        activityFactor: Number(d.activityFactor),
        deficitPct: num("Defizit", d.deficitPct),
        proteinPerKgGoal: num("Protein pro kg", d.proteinPerKgGoal),
        fatMinG: num("Fett min.", d.fatMinG),
        fatMaxG: num("Fett max.", d.fatMaxG),
        meals: [
          { ...DEFAULT_MEALS[0], time: d.lunchTime, kcalSharePct: lunchKcal, proteinSharePct: lunchProtein },
          { ...DEFAULT_MEALS[1], time: d.dinnerTime, kcalSharePct: 100 - lunchKcal, proteinSharePct: 100 - lunchProtein },
        ],
      });
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Card className="space-y-3">
        <h2 className="font-semibold">Körperdaten</h2>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Geschlecht" htmlFor="p-sex">
            <Select id="p-sex" value={d.sex} onChange={set("sex")}>
              <option value="m">männlich</option>
              <option value="w">weiblich</option>
            </Select>
          </Field>
          <Field label="Geburtsjahr" htmlFor="p-year">
            <Input id="p-year" inputMode="numeric" value={d.birthYear} onChange={set("birthYear")} placeholder="z. B. 1990" />
          </Field>
          <Field label="Grösse (cm)" htmlFor="p-height">
            <Input id="p-height" inputMode="decimal" value={d.heightCm} onChange={set("heightCm")} />
          </Field>
          <Field label="Gewicht (kg)" htmlFor="p-weight">
            <Input id="p-weight" inputMode="decimal" value={d.weightKg} onChange={set("weightKg")} />
          </Field>
          <Field label="Zielgewicht (kg)" htmlFor="p-goal">
            <Input id="p-goal" inputMode="decimal" value={d.goalWeightKg} onChange={set("goalWeightKg")} />
          </Field>
        </div>
        <Field label="Aktivität (Faktor für Gesamtumsatz)" htmlFor="p-activity">
          <Select id="p-activity" value={d.activityFactor} onChange={set("activityFactor")}>
            {ACTIVITY_FACTORS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Ziele</h2>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Defizit (%)" htmlFor="p-deficit" hint="Empfohlen ca. 20 %.">
            <Input id="p-deficit" inputMode="decimal" value={d.deficitPct} onChange={set("deficitPct")} />
          </Field>
          <Field label="Protein (g/kg Zielgewicht)" htmlFor="p-protein" hint="z. B. 2,0">
            <Input id="p-protein" inputMode="decimal" value={d.proteinPerKgGoal} onChange={set("proteinPerKgGoal")} />
          </Field>
          <Field label="Fett min. (g)" htmlFor="p-fatmin">
            <Input id="p-fatmin" inputMode="numeric" value={d.fatMinG} onChange={set("fatMinG")} />
          </Field>
          <Field label="Fett max. (g)" htmlFor="p-fatmax">
            <Input id="p-fatmax" inputMode="numeric" value={d.fatMaxG} onChange={set("fatMaxG")} />
          </Field>
        </div>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Mahlzeiten (2 pro Tag)</h2>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Mittag – Uhrzeit" htmlFor="p-lunch-time">
            <Input id="p-lunch-time" type="time" value={d.lunchTime} onChange={set("lunchTime")} />
          </Field>
          <Field label="Abend – Uhrzeit" htmlFor="p-dinner-time">
            <Input id="p-dinner-time" type="time" value={d.dinnerTime} onChange={set("dinnerTime")} />
          </Field>
          <Field label="Mittag: Anteil kcal (%)" htmlFor="p-lunch-kcal" hint="Abend erhält den Rest.">
            <Input id="p-lunch-kcal" inputMode="numeric" value={d.lunchKcal} onChange={set("lunchKcal")} />
          </Field>
          <Field label="Mittag: Anteil Protein (%)" htmlFor="p-lunch-protein">
            <Input id="p-lunch-protein" inputMode="numeric" value={d.lunchProtein} onChange={set("lunchProtein")} />
          </Field>
        </div>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        Profil speichern und Ziele berechnen
      </Button>
      <p className="text-xs text-muted">
        Deine Körperdaten bleiben in diesem Browser. Sie werden nicht an KI-Dienste übermittelt.
      </p>
    </form>
  );
}
