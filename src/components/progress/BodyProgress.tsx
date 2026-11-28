"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Camera, Info, Trash2 } from "lucide-react";
import * as React from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Badge, Card, SectionTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { repos } from "@/data";
import { isDue, movingAverage, trendLine, trendPerWeek } from "@/domain/bodyProgress";
import { formatDate, formatNumber, toDateInputValue } from "@/domain/format";
import { parseNumber } from "@/domain/parse";
import { resizeImage } from "@/lib/utils";

// Datenfarben (validiert für dunkle Flächen): Tageswerte gedämpft, 7-Tage-Schnitt Akzent, Trend gestrichelt
const DAILY = "#6b7280";
const AVG = "#0d9488";
const TREND = "#b45309";
const GRID = "#2a303a";
const AXIS = "#a3acb9";

function WeightEntry() {
  const [date, setDate] = React.useState(() => toDateInputValue(new Date()));
  const [kg, setKg] = React.useState("");
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      className="grid grid-cols-2 items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = parseNumber(kg);
        try {
          if (v === null) throw new Error("Bitte Gewicht eingeben.");
          await repos.body.logWeight(date, v);
          setKg("");
          setMsg({ ok: true, text: "Gespeichert." });
        } catch (err) {
          setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
        }
      }}
    >
      <Field label="Datum" htmlFor="w-date">
        <Input id="w-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Morgengewicht (kg)" htmlFor="w-kg">
        <Input id="w-kg" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="z. B. 158,4" />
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
  );
}

function AdjustmentCard() {
  const data = useLiveQuery(async () => ({ s: await repos.body.currentSuggestion(), history: await repos.body.adjustments() }), []);
  if (!data) return null;
  const { s, history } = data;
  return (
    <Card className={s ? "border-warning/60" : ""}>
      <h3 className="font-semibold">Kalorienanpassung</h3>
      {s ? (
        <>
          <p className="mt-1 text-sm">
            Wochenschnitt: {s.weeklyLossKg > 0 ? `−${formatNumber(s.weeklyLossKg)}` : `+${formatNumber(Math.abs(s.weeklyLossKg))}`} kg
            gegenüber der Vorwoche –{" "}
            {s.kind === "reduce" ? "langsamer als 0,7 kg pro Woche." : "schneller als 1,5 kg pro Woche."}
          </p>
          <p className="mt-2 text-lg font-semibold">{s.description}</p>
          <p className="text-xs text-muted">
            Betrifft nur die geplanten Mahlzeiten (weniger bzw. mehr Kohlenhydrate). Freestyle-Tage und Training bleiben unverändert.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="primary" onClick={() => repos.body.decide(s, true)}>
              Übernehmen
            </Button>
            <Button onClick={() => repos.body.decide(s, false)}>Ablehnen</Button>
          </div>
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">
          Kein Vorschlag. Die App prüft frühestens nach 2 Wochen Messungen (mind. 3 pro Woche) und 2 Wochen nach der letzten
          Anpassung: unter 0,7 kg Abnahme pro Woche → ca. −175 kcal, über 1,5 kg → ca. +175 kcal.
        </p>
      )}
      {history.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-border pt-2 text-xs text-muted">
          {history.slice(0, 5).map((a) => (
            <li key={a.id}>
              {formatDate(a.date)}: {a.description} – {a.status === "accepted" ? "übernommen" : "abgelehnt"}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Measurements() {
  const list = useLiveQuery(() => repos.body.measurements(), []);
  const [v, setV] = React.useState({ waist: "", chest: "", arm: "" });
  const [error, setError] = React.useState<string | null>(null);
  if (!list) return null;
  const today = toDateInputValue(new Date());
  const due = isDue(list.at(-1)?.id, today, 14);
  const n = (s: string) => (s.trim() ? (parseNumber(s) ?? NaN) : undefined);
  const delta = (a?: number, b?: number) => (a !== undefined && b !== undefined ? Math.round((a - b) * 10) / 10 : null);
  const last = list.at(-1);
  const prev = list.at(-2);

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Umfänge (alle 2 Wochen)</h3>
        {due ? <Badge tone="warning">fällig</Badge> : <Badge tone="success">✓ aktuell</Badge>}
      </div>
      <form
        className="mt-2 grid grid-cols-3 gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await repos.body.logMeasurement(today, { waistCm: n(v.waist), chestCm: n(v.chest), armCm: n(v.arm) });
            setV({ waist: "", chest: "", arm: "" });
            setError(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Fehler");
          }
        }}
      >
        {(
          [
            ["waist", "Taille (cm)"],
            ["chest", "Brust (cm)"],
            ["arm", "Oberarm (cm)"],
          ] as const
        ).map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`m-${k}`}>
            <Input id={`m-${k}`} inputMode="decimal" value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
          </Field>
        ))}
        <Button type="submit" className="col-span-3">
          Umfänge für heute speichern
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      {list.length > 0 && (
        <table className="tabular mt-3 w-full text-sm">
          <caption className="sr-only">Umfänge</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-medium">Datum</th>
              <th className="py-1 font-medium">Taille</th>
              <th className="py-1 font-medium">Brust</th>
              <th className="py-1 font-medium">Oberarm</th>
            </tr>
          </thead>
          <tbody>
            {[...list].reverse().slice(0, 8).map((m) => (
              <tr key={m.id} className="border-t border-border">
                <td className="py-1.5">{formatDate(m.id)}</td>
                <td className="py-1.5">{m.waistCm ?? "–"}</td>
                <td className="py-1.5">{m.chestCm ?? "–"}</td>
                <td className="py-1.5">{m.armCm ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {last && prev && delta(last.waistCm, prev.waistCm) !== null && (
        <p className="mt-2 text-sm">
          Taille seit {formatDate(prev.id)}: {delta(last.waistCm, prev.waistCm)! > 0 ? "+" : ""}
          {formatNumber(delta(last.waistCm, prev.waistCm)!)} cm
        </p>
      )}
    </Card>
  );
}

function Photos() {
  const photos = useLiveQuery(() => repos.body.photos(), []);
  const urls = React.useMemo(
    () => new Map((photos ?? []).map((p) => [p.id, URL.createObjectURL(new Blob([p.data], { type: p.mimeType }))])),
    [photos],
  );
  React.useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string | null>(null);
  if (!photos) return null;
  const today = toDateInputValue(new Date());
  const due = isDue(photos[0]?.date, today, 28);
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Fotos (alle 4 Wochen)</h3>
        {due ? <Badge tone="warning">fällig</Badge> : <Badge tone="success">✓ aktuell</Badge>}
      </div>
      <p className="mt-1 text-xs text-muted">
        Privat: nur in diesem Browser gespeichert (und in deinem Backup). Nie an KI-Dienste übermittelt.
      </p>
      <Button className="mt-2" onClick={() => fileRef.current?.click()}>
        <Camera aria-hidden /> Foto hinzufügen
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label="Fortschrittsfoto hochladen"
        data-testid="progress-photo-input"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            const { data, mimeType } = await resizeImage(f, 1400);
            await repos.body.addPhoto(today, data, mimeType);
            setError(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Fehler");
          }
        }}
      />
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      {photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <li key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls.get(p.id)} alt={`Fortschrittsfoto vom ${formatDate(p.date)}`} className="aspect-[3/4] w-full rounded-lg object-cover" />
              <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] text-white">{formatDate(p.date)}</span>
              <Button
                size="icon-sm"
                variant="ghost"
                className="absolute right-0 top-0 bg-black/50 text-white"
                aria-label={`Foto vom ${formatDate(p.date)} löschen`}
                onClick={() => repos.body.deletePhoto(p.id)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Körper: Morgengewicht mit 7-Tage-Schnitt und Trend, Anpassung, Umfänge, Fotos. */
export function BodyProgress() {
  const weights = useLiveQuery(() => repos.body.weights(), []);
  if (!weights) return <p className="py-6 text-muted">Lädt …</p>;
  const pts = weights.map((w) => ({ date: w.id, kg: w.kg }));
  const avg = movingAverage(pts);
  const trend = trendLine(pts.slice(-28));
  const perWeek = trendPerWeek(pts.slice(-28));
  const rows = pts.map((p, i) => ({
    label: formatDate(p.date).slice(0, 5),
    kg: p.kg,
    avg: avg[i].avg,
    trend: trend.find((t) => t.date === p.date)?.kg,
  }));

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-semibold">Morgengewicht</h3>
        <div className="mt-2">
          <WeightEntry />
        </div>
        {pts.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div>
              <p className="text-xs text-muted">7-Tage-Schnitt</p>
              <p className="tabular text-2xl font-semibold">{formatNumber(avg.at(-1)!.avg)} kg</p>
            </div>
            <div>
              <p className="text-xs text-muted">Trend (letzte 4 Wochen)</p>
              <p className="tabular text-2xl font-semibold">
                {perWeek === null ? "–" : `${perWeek > 0 ? "+" : "−"}${formatNumber(Math.abs(perWeek))} kg/Wo.`}
              </p>
            </div>
          </div>
        )}
        {rows.length >= 2 ? (
          <figure aria-label="Diagramm: Morgengewicht, 7-Tage-Schnitt und Trend" className="mt-3">
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 4 }}>
                <CartesianGrid stroke={GRID} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="label" stroke={GRID} tick={{ fill: AXIS, fontSize: 12 }} tickLine={false} />
                <YAxis stroke={GRID} tick={{ fill: AXIS, fontSize: 12 }} tickLine={false} axisLine={false} width={48} domain={["auto", "auto"]} />
                <Tooltip contentStyle={{ background: "#1c2027", border: "1px solid #2a303a", borderRadius: 8 }} />
                <Legend wrapperStyle={{ fontSize: 12, color: AXIS }} />
                <Line name="Tageswert" dataKey="kg" stroke={DAILY} strokeWidth={0} dot={{ r: 3, fill: DAILY }} isAnimationActive={false} />
                <Line name="7-Tage-Schnitt" dataKey="avg" stroke={AVG} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line name="Trend" dataKey="trend" stroke={TREND} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </figure>
        ) : (
          <p className="mt-3 text-sm text-muted">Ab zwei Messungen erscheint hier der Verlauf.</p>
        )}
        <details className="mt-2 text-xs text-muted">
          <summary className="inline-flex min-h-8 cursor-pointer items-center gap-1">
            <Info className="size-3.5" aria-hidden /> Wie berechnet?
          </summary>
          <p className="mt-1">
            7-Tage-Schnitt = Mittel aller Messungen der letzten 7 Kalendertage. Trend = lineare Regression über die letzten 4
            Wochen, umgerechnet auf kg pro Woche. Tagesschwankungen von 1–2 kg (Wasser, Salz) sind normal.
          </p>
        </details>
      </Card>

      <AdjustmentCard />

      <SectionTitle>Umfänge und Fotos</SectionTitle>
      <Measurements />
      <Photos />
    </div>
  );
}
