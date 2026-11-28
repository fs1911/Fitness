"use client";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { DeviceImage } from "@/components/DeviceImage";
import { ExerciseSettingsDialog } from "@/components/ExerciseSettingsDialog";
import { Button } from "@/components/ui/button";
import { Badge, Card, SectionTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { GENERAL_RULES } from "@/data/seed/planV2";
import { MUSCLE_GROUPS, MUSCLE_GROUP_LABELS, type Exercise } from "@/domain/types";
import { useDeviceMap, useExerciseMap } from "@/hooks/useData";

/** Übungsbibliothek: Ausführungshinweise und persönliche Geräteeinstellungen. */
export default function ExerciseLibraryPage() {
  const exercises = useExerciseMap();
  const devices = useDeviceMap();
  const [q, setQ] = React.useState("");
  const [editing, setEditing] = React.useState<Exercise | null>(null);
  if (!exercises || !devices) return <p className="py-10 text-center text-muted">Lädt …</p>;
  const needle = q.trim().toLowerCase();
  const list = [...exercises.values()].filter(
    (e) => !e.archivedAt && (!needle || `${e.name} ${devices.get(e.deviceId)?.name ?? ""}`.toLowerCase().includes(needle)),
  );

  return (
    <div>
      <Link href="/plan/" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted">
        <ArrowLeft className="size-4" aria-hidden /> Trainingsplan
      </Link>
      <h1 className="text-2xl font-semibold">Übungsbibliothek</h1>

      <Card className="mt-3">
        <h2 className="font-semibold">Grundregeln</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {GENERAL_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </Card>

      <label htmlFor="lib-search" className="sr-only">
        Übung suchen
      </label>
      <Input id="lib-search" className="mt-4" placeholder="Übung oder Gerät suchen" value={q} onChange={(e) => setQ(e.target.value)} />

      {MUSCLE_GROUPS.map((mg) => {
        const items = list.filter((e) => e.muscleGroup === mg).sort((a, b) => a.name.localeCompare(b.name, "de-CH"));
        if (items.length === 0) return null;
        return (
          <section key={mg}>
            <SectionTitle>{MUSCLE_GROUP_LABELS[mg]}</SectionTitle>
            <ul className="space-y-3">
              {items.map((e) => {
                const d = devices.get(e.deviceId);
                return (
                  <li key={e.id}>
                    <Card className="p-3">
                      <div className="flex gap-3">
                        <DeviceImage device={d} illustrationKey={e.illustrationKey} size="thumb" />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold">{e.name}</h3>
                          <p className="truncate text-sm text-muted">{d?.name ?? "Kein Gerät"}</p>
                          {d && d.brand === "Offen" && <Badge tone="warning">Marke noch nicht hinterlegt</Badge>}
                        </div>
                      </div>
                      {e.cues?.length ? (
                        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">
                          {e.cues.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-muted">Keine Hinweise hinterlegt.</p>
                      )}
                      <Button size="sm" className="mt-2" onClick={() => setEditing(e)}>
                        <SlidersHorizontal aria-hidden /> Geräteeinstellungen (Sitzhöhe, Polster …)
                      </Button>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {editing && (
        <ExerciseSettingsDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          exerciseId={editing.id}
          deviceId={editing.deviceId}
          title={editing.name}
        />
      )}
    </div>
  );
}
