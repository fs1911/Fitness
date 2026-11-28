"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Info, Trash2 } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, SectionTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { repos } from "@/data";
import type { ImportPreviewRow } from "@/data/repositories/cardio";
import { useSyncStatus } from "@/data/sync";
import { fetchGarmin } from "@/data/wearables";
import { CARDIO_TYPE_LABELS, DEFAULT_ZONE2, isZone2, type CardioSession } from "@/domain/cardio";
import { formatDate, formatNumber, formatTime, startOfWeek, toDateInputValue } from "@/domain/format";
import type { GarminImport } from "@/domain/garmin";
import { parseNumber } from "@/domain/parse";

type Tab = "einheiten" | "einstellungen";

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


function GarminSync() {
  const sync = useSyncStatus();
  const [days, setDays] = React.useState("7");
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState<{ rows: ImportPreviewRow[]; data: GarminImport } | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);

  if (!sync.email) {
    return (
      <Card>
        <p className="text-sm text-muted">Für den Garmin-Abruf bitte zuerst unter Einstellungen → Konto und Sync anmelden.</p>
      </Card>
    );
  }
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold">
        <Download className="size-4" aria-hidden /> Von Garmin abrufen
      </h2>
      <div className="mt-2 grid grid-cols-2 items-end gap-2">
        <Field label="Zeitraum" htmlFor="g-days">
          <Select id="g-days" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="1">Heute</option>
            <option value="7">Letzte 7 Tage</option>
            <option value="14">Letzte 14 Tage</option>
            <option value="31">Letzte 31 Tage</option>
          </Select>
        </Field>
        <Button
          variant="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            setPreview(null);
            try {
              const to = new Date();
              const from = new Date();
              from.setDate(from.getDate() - (Number(days) - 1));
              const data = await fetchGarmin(toDateInputValue(from), toDateInputValue(to));
              setPreview({ rows: await repos.cardio.previewImport(data.activities), data });
            } catch (err) {
              setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Lädt …" : "Abrufen"}
        </Button>
      </div>
      {preview && (
        <div className="mt-3">
          <p className="text-sm font-medium">
            {preview.rows.length} Cardio-Einheit{preview.rows.length === 1 ? "" : "en"}, {preview.data.days.length} Tag
            {preview.data.days.length === 1 ? "" : "e"} mit Schritten/Ruhepuls
            {preview.data.skipped ? ` · ${preview.data.skipped} übersprungen (z. B. Krafttraining)` : ""}
          </p>
          <ul className="mt-1 divide-y divide-border text-sm">
            {preview.rows.map((r, i) => (
              <li key={i} className="py-2">
                <p className="tabular">
                  {formatDate(r.input.startedAt)}, {formatTime(r.input.startedAt)} · {CARDIO_TYPE_LABELS[r.input.type]} ·{" "}
                  {formatNumber(r.input.durationMin)} Min.
                  {r.input.distanceKm !== undefined ? ` · ${formatNumber(r.input.distanceKm)} km` : ""}
                  {r.input.avgHr !== undefined ? ` · Ø ${r.input.avgHr} bpm` : ""}
                </p>
                <p className={r.duplicateOf ? "text-muted" : "text-success"}>{r.duplicateOf ? "Schon vorhanden – fehlende Werte werden ergänzt" : "Neu"}</p>
              </li>
            ))}
          </ul>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              variant="primary"
              onClick={async () => {
                const res = await repos.cardio.importRows(preview.rows);
                for (const d of preview.data.days) {
                  if (d.steps !== undefined || d.restingHr !== undefined) {
                    await repos.cardio.logMetric(d.date, { steps: d.steps, restingHr: d.restingHr }, "garmin");
                  }
                }
                setPreview(null);
                setMsg({ ok: true, text: `${res.added} neu, ${res.merged} ergänzt, ${preview.data.days.length} Tageswerte übernommen.` });
              }}
            >
              Übernehmen
            </Button>
            <Button onClick={() => setPreview(null)}>Verwerfen</Button>
          </div>
        </div>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
          {msg.text}
        </p>
      )}
    </Card>
  );
}

function DistanceEdit({ s }: { s: CardioSession }) {
  const [v, setV] = React.useState(s.distanceKm !== undefined ? String(s.distanceKm).replace(".", ",") : "");
  const [err, setErr] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const id = `dist-${s.id}`;
  return (
    <form
      className="mt-2 flex items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const n = v.trim() ? parseNumber(v) : null;
          if (v.trim() && n === null) throw new Error("Bitte Zahl eingeben, z. B. 4,2.");
          const { id: _id, createdAt: _c, updatedAt: _u, ...input } = s;
          void _id;
          void _c;
          void _u;
          await repos.cardio.update(s.id, { ...input, distanceKm: n ?? undefined });
          setErr(null);
          setSaved(true);
        } catch (er) {
          setErr(er instanceof Error ? er.message : "Fehler");
        }
      }}
    >
      <Field label="Distanz (km)" htmlFor={id} className="flex-1" error={err}>
        <Input
          id={id}
          inputMode="decimal"
          value={v}
          onChange={(e) => {
            setV(e.target.value);
            setSaved(false);
          }}
          placeholder="z. B. 4,2"
        />
      </Field>
      <Button type="submit" size="sm">
        {saved ? "✓" : "Speichern"}
      </Button>
    </form>
  );
}

function Sessions() {
  const sessions = useLiveQuery(() => repos.cardio.list(), []);
  const z2 = useZone2();
  const [del, setDel] = React.useState<CardioSession | null>(null);
  if (!sessions) return null;
  if (sessions.length === 0) {
    return <EmptyState title="Noch keine Cardio-Einheiten">Rufe deine Einheiten oben von Garmin ab.</EmptyState>;
  }
  return (
    <>
      <SectionTitle>Einheiten</SectionTitle>
      <Card className="p-0">
        <ul className="divide-y divide-border">
          {sessions.slice(0, 50).map((s) => {
            const z = z2 ? isZone2(s.avgHr, z2) : null;
            return (
              <li key={s.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {CARDIO_TYPE_LABELS[s.type]} {z === true && s.durationMin >= 30 ? <Badge tone="success">Zone 2</Badge> : null}
                    </p>
                    <p className="tabular text-sm text-muted">
                      {formatDate(s.startedAt)}, {formatTime(s.startedAt)} · {formatNumber(s.durationMin)} Min.
                      {s.avgHr !== undefined ? ` · Ø ${s.avgHr} bpm` : ""}
                      {s.kcal !== undefined ? ` · ${formatNumber(s.kcal)} kcal` : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" aria-label="Einheit löschen" onClick={() => setDel(s)}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <DistanceEdit s={s} />
              </li>
            );
          })}
        </ul>
      </Card>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title="Einheit löschen?"
        description="Die Cardio-Einheit wird entfernt. Ein erneuter Garmin-Abruf holt sie wieder."
        confirmLabel="Löschen"
        danger
        onConfirm={async () => {
          if (del) await repos.cardio.remove(del.id);
          setDel(null);
        }}
      />
    </>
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
        Daten kommen über die Garmin Connect Personal API (Schlüssel nur serverseitig, in Garmin Connect widerrufbar). Apple Health
        wird nicht unterstützt.
      </p>
    </Card>
  );
}


export default function CardioPage() {
  const [tab, setTab] = React.useState<Tab>("einheiten");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Cardio</h1>
      <WeekCard />
      <Segmented
        label="Bereich"
        value={tab}
        onChange={setTab}
        options={[
          { value: "einheiten", label: "Einheiten" },
          { value: "einstellungen", label: "Zone 2" },
        ]}
      />
      {tab === "einheiten" && (
        <>
          <GarminSync />
          <Sessions />
        </>
      )}
      {tab === "einstellungen" && <Zone2Settings />}
    </div>
  );
}
