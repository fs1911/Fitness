"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Camera, FileUp, Info, Link2, Trash2 } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, SectionTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { repos } from "@/data";
import { visionStatus } from "@/data/cardioVision";
import type { ImportPreviewRow } from "@/data/repositories/cardio";
import { FileImportProvider, GarminPersonalApiProvider, ManualProvider } from "@/data/wearables";
import {
  CARDIO_SOURCE_LABELS,
  CARDIO_TYPES,
  CARDIO_TYPE_LABELS,
  DEFAULT_ZONE2,
  isZone2,
  type CardioSession,
  type CardioType,
} from "@/domain/cardio";
import { formatDate, formatNumber, formatTime, startOfWeek, toDateInputValue } from "@/domain/format";
import { parseNumber } from "@/domain/parse";

type Tab = "erfassen" | "verlauf" | "einstellungen";

function useZone2() {
  return useLiveQuery(() => repos.cardio.zone2(), []);
}

function WeekCard() {
  const week = useLiveQuery(() => repos.cardio.week(startOfWeek()), []);
  if (week === undefined) return null;
  if (week === null) {
    return (
      <Card>
        <p className="text-sm text-muted">
          Für Zone 2 braucht die App dein Geburtsjahr. Bitte unter Ernährung → Ziele das Profil speichern.
        </p>
      </Card>
    );
  }
  const rhDelta = week.restingHrAvg !== null && week.restingHrPrevAvg !== null ? week.restingHrAvg - week.restingHrPrevAvg : null;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Diese Woche</h2>
        <Badge tone={week.zone2Sessions >= week.zone2Target ? "success" : "neutral"}>
          Zone 2: {week.zone2Sessions} / {week.zone2Target}
        </Badge>
      </div>
      <dl className="tabular mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Cardio gesamt</dt>
        <dd>
          {week.totalMinutes} Min. ({week.sessions} Einheit{week.sessions === 1 ? "" : "en"})
        </dd>
        <dt className="text-muted">Schritte Ø</dt>
        <dd>
          {week.avgSteps === null ? "–" : `${formatNumber(week.avgSteps)} / Tag`}
          {week.avgSteps !== null && week.avgSteps < 8000 ? " (Ziel 8'000–10'000)" : ""}
        </dd>
        <dt className="text-muted">Ruhepuls Ø</dt>
        <dd>
          {week.restingHrAvg ?? "–"}
          {rhDelta !== null ? ` (${rhDelta > 0 ? "+" : rhDelta < 0 ? "−" : "±"}${Math.abs(rhDelta)} zur Vorwoche)` : ""}
        </dd>
        <dt className="text-muted">kcal laut Geräten</dt>
        <dd>{week.kcal > 0 ? formatNumber(week.kcal) : "–"}</dd>
      </dl>
      <p className="mt-2 text-xs text-muted">
        Zone 2 = {week.bounds.low}–{week.bounds.high} Schläge/Min. ({week.bounds.lowPct}–{week.bounds.highPct} % von 220 − Alter{" "}
        {week.bounds.age}). Ziel: 3 Einheiten à 30–45 Min. Die Cardio-kcal sind nur informativ und verändern dein Essensziel nicht.
      </p>
    </Card>
  );
}

const EMPTY = { date: "", time: "", type: "laufband" as CardioType, duration: "", distance: "", kcal: "", avgHr: "", maxHr: "", incline: "", resistance: "", speed: "", note: "" };

function ManualForm() {
  const [v, setV] = React.useState(() => {
    const now = new Date();
    return { ...EMPTY, date: toDateInputValue(now), time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` };
  });
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((p) => ({ ...p, [k]: e.target.value }));
  const n = (s: string) => (s.trim() ? (parseNumber(s) ?? NaN) : undefined);
  const vision = visionStatus();

  return (
    <Card>
      <h2 className="font-semibold">Einheit erfassen</h2>
      <div className="mt-2 rounded-xl border border-dashed border-border p-3 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <Camera className="size-4" aria-hidden /> Foto vom Display
        </p>
        <p className="mt-1 text-muted">
          {vision.available
            ? "Wird mit dem Login freigeschaltet: Foto aufnehmen, die erkannten Werte erscheinen zur Kontrolle im Formular."
            : vision.reason}
        </p>
      </div>
      <form
        className="mt-3 grid grid-cols-2 items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const duration = n(v.duration);
            if (duration === undefined) throw new Error("Bitte Dauer eingeben.");
            const startedAt = new Date(`${v.date}T${v.time || "00:00"}`);
            if (Number.isNaN(startedAt.getTime())) throw new Error("Ungültiges Datum.");
            const res = await repos.cardio.save(
              ManualProvider.fromForm({
                startedAt: startedAt.toISOString(),
                type: v.type,
                durationMin: duration,
                distanceKm: n(v.distance),
                kcal: n(v.kcal),
                avgHr: n(v.avgHr),
                maxHr: n(v.maxHr),
                inclinePct: n(v.incline),
                resistance: n(v.resistance),
                speedKmh: n(v.speed),
                note: v.note.trim() || undefined,
              }),
            );
            setV((p) => ({ ...EMPTY, date: p.date, time: p.time, type: p.type }));
            setMsg({ ok: true, text: res.merged ? "Mit vorhandener Einheit zusammengeführt." : "Gespeichert." });
          } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
          }
        }}
      >
        <Field label="Datum" htmlFor="c-date">
          <Input id="c-date" type="date" value={v.date} onChange={set("date")} />
        </Field>
        <Field label="Startzeit" htmlFor="c-time">
          <Input id="c-time" type="time" value={v.time} onChange={set("time")} />
        </Field>
        <Field label="Gerät / Art" htmlFor="c-type">
          <Select id="c-type" value={v.type} onChange={set("type")}>
            {CARDIO_TYPES.map((t) => (
              <option key={t} value={t}>
                {CARDIO_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Dauer (Min.)" htmlFor="c-dur">
          <Input id="c-dur" inputMode="decimal" value={v.duration} onChange={set("duration")} placeholder="z. B. 40" />
        </Field>
        <Field label="Distanz (km)" htmlFor="c-dist">
          <Input id="c-dist" inputMode="decimal" value={v.distance} onChange={set("distance")} />
        </Field>
        <Field label="kcal (Gerät)" htmlFor="c-kcal">
          <Input id="c-kcal" inputMode="numeric" value={v.kcal} onChange={set("kcal")} />
        </Field>
        <Field label="Ø Puls" htmlFor="c-hr">
          <Input id="c-hr" inputMode="numeric" value={v.avgHr} onChange={set("avgHr")} />
        </Field>
        <Field label="Max. Puls" htmlFor="c-maxhr">
          <Input id="c-maxhr" inputMode="numeric" value={v.maxHr} onChange={set("maxHr")} />
        </Field>
        <Field label="Steigung (%)" htmlFor="c-inc">
          <Input id="c-inc" inputMode="decimal" value={v.incline} onChange={set("incline")} />
        </Field>
        <Field label="Widerstand" htmlFor="c-res">
          <Input id="c-res" inputMode="decimal" value={v.resistance} onChange={set("resistance")} />
        </Field>
        <Field label="Tempo (km/h)" htmlFor="c-speed">
          <Input id="c-speed" inputMode="decimal" value={v.speed} onChange={set("speed")} />
        </Field>
        <Field label="Notiz" htmlFor="c-note">
          <Input id="c-note" value={v.note} onChange={set("note")} />
        </Field>
        <Button type="submit" variant="primary" className="col-span-2">
          Speichern
        </Button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`col-span-2 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
            {msg.text}
          </p>
        )}
      </form>
    </Card>
  );
}

function FileImport() {
  const [rows, setRows] = React.useState<ImportPreviewRow[] | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const garmin = GarminPersonalApiProvider.status();

  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold">
        <FileUp className="size-4" aria-hidden /> Import aus Garmin Connect
      </h2>
      <p className="mt-1 text-sm text-muted">
        In Garmin Connect eine Aktivität als FIT, GPX oder TCX exportieren – oder die Aktivitätenliste als CSV. Die Datei wird nur in
        diesem Browser gelesen.
      </p>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".fit,.gpx,.tcx,.csv"
        aria-label="Aktivitätsdatei wählen"
        className="mt-2 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-2 file:text-foreground"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          setMsg(null);
          setRows(null);
          try {
            const inputs = (await Promise.all(files.map((f) => FileImportProvider.read(f)))).flat();
            setRows(await repos.cardio.previewImport(inputs));
          } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : "Datei konnte nicht gelesen werden." });
          }
        }}
      />
      {rows && (
        <div className="mt-3">
          <p className="text-sm font-medium">Vorschau – bitte prüfen</p>
          <ul className="mt-1 divide-y divide-border text-sm">
            {rows.map((r, i) => (
              <li key={i} className="py-2">
                <p className="tabular">
                  {formatDate(r.input.startedAt)}, {formatTime(r.input.startedAt)} · {CARDIO_TYPE_LABELS[r.input.type]} ·{" "}
                  {formatNumber(r.input.durationMin)} Min.
                  {r.input.distanceKm !== undefined ? ` · ${formatNumber(r.input.distanceKm)} km` : ""}
                  {r.input.avgHr !== undefined ? ` · Ø ${r.input.avgHr} bpm` : ""}
                </p>
                {r.error ? (
                  <p className="text-danger">Wird übersprungen: {r.error}</p>
                ) : r.duplicateOf ? (
                  <p className="text-warning">Duplikat – wird mit der vorhandenen Einheit zusammengeführt (fehlende Werte ergänzt).</p>
                ) : (
                  <p className="text-muted">Neu</p>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              variant="primary"
              disabled={rows.every((r) => r.error)}
              onClick={async () => {
                const res = await repos.cardio.importRows(rows);
                setRows(null);
                if (inputRef.current) inputRef.current.value = "";
                setMsg({ ok: true, text: `${res.added} neu übernommen, ${res.merged} zusammengeführt.` });
              }}
            >
              Übernehmen
            </Button>
            <Button
              onClick={() => {
                setRows(null);
                if (inputRef.current) inputRef.current.value = "";
              }}
            >
              Verwerfen
            </Button>
          </div>
        </div>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
          {msg.text}
        </p>
      )}
      <div className="mt-3 border-t border-border pt-3 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <Link2 className="size-4" aria-hidden /> {GarminPersonalApiProvider.label}
        </p>
        <p className="mt-1 text-muted">{garmin.available ? "Verfügbar." : garmin.reason}</p>
      </div>
    </Card>
  );
}

function DailyMetrics() {
  const [date, setDate] = React.useState(() => toDateInputValue(new Date()));
  const [steps, setSteps] = React.useState("");
  const [rhr, setRhr] = React.useState("");
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const n = (s: string) => (s.trim() ? (parseNumber(s.replace(/['’]/g, "")) ?? NaN) : undefined);
  return (
    <Card>
      <h2 className="font-semibold">Schritte und Ruhepuls</h2>
      <form
        className="mt-2 grid grid-cols-2 items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await repos.cardio.logMetric(date, { steps: n(steps), restingHr: n(rhr) });
            setSteps("");
            setRhr("");
            setMsg({ ok: true, text: "Gespeichert." });
          } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
          }
        }}
      >
        <Field label="Datum" htmlFor="m-date" className="col-span-2">
          <Input id="m-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Schritte" htmlFor="m-steps">
          <Input id="m-steps" inputMode="numeric" value={steps} onChange={(e) => setSteps(e.target.value)} />
        </Field>
        <Field label="Ruhepuls" htmlFor="m-rhr">
          <Input id="m-rhr" inputMode="numeric" value={rhr} onChange={(e) => setRhr(e.target.value)} />
        </Field>
        <Button type="submit" className="col-span-2">
          Tageswerte speichern
        </Button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`col-span-2 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
            {msg.text}
          </p>
        )}
      </form>
    </Card>
  );
}

function History() {
  const sessions = useLiveQuery(() => repos.cardio.list(), []);
  const metrics = useLiveQuery(() => repos.cardio.metrics(), []);
  const z2 = useZone2();
  const [del, setDel] = React.useState<CardioSession | null>(null);
  if (!sessions || !metrics) return null;
  return (
    <div className="space-y-4">
      {sessions.length === 0 ? (
        <EmptyState title="Noch keine Cardio-Einheiten">Erfasse eine Einheit manuell oder importiere eine Datei aus Garmin Connect.</EmptyState>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-border">
            {sessions.map((s) => {
              const z = z2 ? isZone2(s.avgHr, z2) : null;
              return (
                <li key={s.id} className="flex items-start justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {CARDIO_TYPE_LABELS[s.type]}{" "}
                      {z === true && s.durationMin >= 30 ? <Badge tone="success">Zone 2</Badge> : null}
                    </p>
                    <p className="tabular text-sm text-muted">
                      {formatDate(s.startedAt)}, {formatTime(s.startedAt)} · {formatNumber(s.durationMin)} Min.
                      {s.distanceKm !== undefined ? ` · ${formatNumber(s.distanceKm)} km` : ""}
                      {s.avgHr !== undefined ? ` · Ø ${s.avgHr} bpm` : ""}
                      {s.kcal !== undefined ? ` · ${formatNumber(s.kcal)} kcal` : ""}
                    </p>
                    <p className="text-xs text-muted">
                      Quelle: {CARDIO_SOURCE_LABELS[s.source]}
                      {s.rawRef ? ` · ${s.rawRef}` : ""}
                      {s.note ? ` · ${s.note}` : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" aria-label="Einheit löschen" onClick={() => setDel(s)}>
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {metrics.length > 0 && (
        <>
          <SectionTitle>Tageswerte</SectionTitle>
          <Card className="p-0">
            <ul className="divide-y divide-border text-sm">
              {[...metrics].reverse().slice(0, 14).map((m) => (
                <li key={m.id} className="tabular flex justify-between px-4 py-2">
                  <span>{formatDate(m.id)}</span>
                  <span>
                    {m.steps !== undefined ? `${formatNumber(m.steps)} Schritte` : ""}
                    {m.steps !== undefined && m.restingHr !== undefined ? " · " : ""}
                    {m.restingHr !== undefined ? `Ruhepuls ${m.restingHr}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title="Einheit löschen?"
        description="Die Cardio-Einheit wird endgültig entfernt."
        confirmLabel="Löschen"
        danger
        onConfirm={async () => {
          if (del) await repos.cardio.remove(del.id);
          setDel(null);
        }}
      />
    </div>
  );
}

function Zone2Settings() {
  const z2 = useZone2();
  const settings = useLiveQuery(() => repos.settings.get(), []);
  const [lo, setLo] = React.useState<string | null>(null);
  const [hi, setHi] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  if (!settings) return null;
  const loV = lo ?? String(settings.zone2LowPct ?? DEFAULT_ZONE2.lowPct);
  const hiV = hi ?? String(settings.zone2HighPct ?? DEFAULT_ZONE2.highPct);
  return (
    <Card>
      <h2 className="font-semibold">Zone-2-Grenzen</h2>
      <p className="mt-1 text-sm text-muted">
        Richtwert: 60–70 % der geschätzten Maximalfrequenz (220 − Alter). Die Formel ist eine grobe Schätzung – passe die Grenzen an,
        wenn du deine Werte aus einem Test kennst.
      </p>
      <form
        className="mt-2 grid grid-cols-2 items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const l = parseNumber(loV);
            const h = parseNumber(hiV);
            if (l === null || h === null) throw new Error("Bitte beide Grenzen eingeben.");
            await repos.settings.update({ zone2LowPct: l, zone2HighPct: h });
            setLo(null);
            setHi(null);
            setMsg({ ok: true, text: "Gespeichert." });
          } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
          }
        }}
      >
        <Field label="Untergrenze (%)" htmlFor="z-lo">
          <Input id="z-lo" inputMode="numeric" value={loV} onChange={(e) => setLo(e.target.value)} />
        </Field>
        <Field label="Obergrenze (%)" htmlFor="z-hi">
          <Input id="z-hi" inputMode="numeric" value={hiV} onChange={(e) => setHi(e.target.value)} />
        </Field>
        <Button type="submit" className="col-span-2">
          Grenzen speichern
        </Button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`col-span-2 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
            {msg.text}
          </p>
        )}
      </form>
      {z2 && (
        <p className="tabular mt-2 text-sm">
          Aktuell: {z2.low}–{z2.high} Schläge/Min. (Max. geschätzt {z2.maxHr}, Alter {z2.age})
        </p>
      )}
      <p className="mt-3 flex gap-2 border-t border-border pt-3 text-xs text-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        Apple Health wird nicht unterstützt. Garmin-Daten kommen per Datei-Import; eine direkte Verbindung ist vorbereitet, aber nicht
        aktiviert.
      </p>
    </Card>
  );
}

export default function CardioPage() {
  const [tab, setTab] = React.useState<Tab>("erfassen");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Cardio</h1>
      <WeekCard />
      <Segmented
        label="Bereich"
        value={tab}
        onChange={setTab}
        options={[
          { value: "erfassen", label: "Erfassen" },
          { value: "verlauf", label: "Verlauf" },
          { value: "einstellungen", label: "Zone 2" },
        ]}
      />
      {tab === "erfassen" && (
        <>
          <ManualForm />
          <FileImport />
          <DailyMetrics />
        </>
      )}
      {tab === "verlauf" && <History />}
      {tab === "einstellungen" && <Zone2Settings />}
    </div>
  );
}
