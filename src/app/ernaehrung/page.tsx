"use client";
import { AlertTriangle, Info, Pencil } from "lucide-react";
import * as React from "react";
import { MedicalNotice } from "@/components/nutrition/MedicalNotice";
import { ExclusionsManager } from "@/components/nutrition/ExclusionsManager";
import { IngredientsManager } from "@/components/nutrition/IngredientsManager";
import { ProfileForm } from "@/components/nutrition/ProfileForm";
import { TodayMeals } from "@/components/nutrition/TodayMeals";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { repos } from "@/data";
import { computeTargets } from "@/domain/energy";
import { formatNumber } from "@/domain/format";
import { useLive } from "@/hooks/useData";

function Macro({ label, value, unit }: { label: string; value: number; unit: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="tabular text-lg font-semibold">
        {formatNumber(value)} {unit}
      </p>
    </div>
  );
}

type Tab = "gerichte" | "ziele" | "zutaten" | "ausschluesse";

export default function NutritionPage() {
  const profile = useLive(() => repos.profile.get(), []);
  const [editing, setEditing] = React.useState(false);
  const [tab, setTab] = React.useState<Tab>("gerichte");

  if (profile === undefined) return <p className="py-10 text-center text-muted">Lädt …</p>;

  if (profile === null || editing) {
    return (
      <div>
        <h1 className="mb-1 text-2xl font-semibold">{profile ? "Profil bearbeiten" : "Ernährung einrichten"}</h1>
        <p className="mb-4 text-sm text-muted">
          Aus deinen Angaben berechnet die App Grundumsatz, Gesamtumsatz, Kalorienziel und Makros. Alles ist jederzeit
          änderbar.
        </p>
        <div className="mb-4">
          <MedicalNotice />
        </div>
        <ProfileForm profile={profile ?? undefined} onSaved={() => setEditing(false)} />
        {profile && (
          <Button className="mt-2 w-full" onClick={() => setEditing(false)}>
            Abbrechen
          </Button>
        )}
      </div>
    );
  }

  const t = computeTargets(profile);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Ernährung</h1>
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          <Pencil aria-hidden /> Profil
        </Button>
      </div>

      <Segmented
        label="Bereich wählen"
        value={tab}
        onChange={setTab}
        className="mb-4"
        options={[
          { value: "gerichte", label: "Gerichte" },
          { value: "ziele", label: "Ziele" },
          { value: "zutaten", label: "Zutaten" },
          { value: "ausschluesse", label: "Ausschlüsse" },
        ]}
      />

      {tab === "gerichte" && <TodayMeals profile={profile} />}
      {tab === "zutaten" && <IngredientsManager />}
      {tab === "ausschluesse" && <ExclusionsManager />}
      {tab === "ziele" && (
        <>
          <Card>
            <p className="text-sm text-muted">Tagesziel</p>
            <p className="tabular text-3xl font-semibold">{formatNumber(t.day.kcal)} kcal</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Macro label="Protein" value={t.day.proteinG} unit="g" />
              <Macro label="Kohlenhydrate" value={t.day.carbsG} unit="g" />
              <Macro label="Fett" value={t.day.fatG} unit="g" />
            </div>
            <details className="mt-3 text-sm text-muted">
              <summary className="inline-flex min-h-8 cursor-pointer items-center gap-1">
                <Info className="size-4" aria-hidden /> Wie berechnet?
              </summary>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>
                  Grundumsatz (Mifflin-St Jeor, {t.age} Jahre): <strong>{formatNumber(t.bmr)} kcal</strong>
                </li>
                <li>
                  Gesamtumsatz = Grundumsatz × {String(profile.activityFactor).replace(".", ",")}:{" "}
                  <strong>{formatNumber(t.tdee)} kcal</strong>
                </li>
                <li>Ziel = Gesamtumsatz − {profile.deficitPct} % Defizit, auf 10 kcal gerundet.</li>
                <li>
                  Protein = {String(profile.proteinPerKgGoal).replace(".", ",")} g × {profile.goalWeightKg} kg
                  Zielgewicht; Fett = Mitte von {profile.fatMinG}–{profile.fatMaxG} g; Kohlenhydrate = Rest (4 / 4 / 9
                  kcal pro g).
                </li>
              </ul>
            </details>
          </Card>

          {t.warnings.length > 0 && (
            <div role="alert" className="mt-3 space-y-1 rounded-2xl border border-warning/50 p-3 text-sm">
              {t.warnings.map((w) => (
                <p key={w} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> {w}
                </p>
              ))}
            </div>
          )}

          <SectionTitle>Mahlzeiten</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            {t.meals.map((m) => (
              <Card key={m.id}>
                <p className="text-sm text-muted">
                  {m.name} · {m.time}
                </p>
                <p className="tabular text-2xl font-semibold">{formatNumber(m.kcal)} kcal</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Macro label="Protein" value={m.proteinG} unit="g" />
                  <Macro label="KH" value={m.carbsG} unit="g" />
                  <Macro label="Fett" value={m.fatG} unit="g" />
                </div>
              </Card>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Kein Frühstück, keine Snacks. Verteilung im Profil änderbar.</p>

          <SectionTitle>Kontrolle</SectionTitle>
          <Card className="text-sm">
            <p>
              BMI: <strong className="tabular">{String(t.bmi).replace(".", ",")}</strong> · Zielverlust 0,7–1 % pro
              Woche:{" "}
              <strong className="tabular">
                {String(t.weeklyLossKg.min).replace(".", ",")}–{String(t.weeklyLossKg.max).replace(".", ",")} kg
              </strong>
            </p>
            <p className="mt-1 text-xs text-muted">
              Kalorien aus Cardio verändern das Essensziel nicht automatisch. Anpassungen erfolgen später anhand des
              Gewichtstrends und immer erst nach deiner Bestätigung.
            </p>
          </Card>

          <div className="mt-4">
            <MedicalNotice />
          </div>
        </>
      )}
    </div>
  );
}
