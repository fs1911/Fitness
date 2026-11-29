"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Info, Plus } from "lucide-react";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { repos } from "@/data";
import { useSyncStatus } from "@/data/sync";
import { fetchGarmin } from "@/data/wearables";
import {
  CARDIO_TYPES,
  CARDIO_TYPE_LABELS,
  DEFAULT_ZONE2,
  cardioSummary,
  parseDurationInput,
  weeklyTotals,
  type CardioSession,
  type CardioType,
} from "@/domain/cardio";
import { formatDate, formatNumber, formatTime, startOfWeek, toDateInputValue } from "@/domain/format";
import { garminRange } from "@/domain/garmin";
import { parseNumber } from "@/domain/parse";

type Tab = "uebersicht" | "einstellungen";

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
  const last = useLiveQuery(() => repos.cardio.lastGarminFetch(), []);
  const [busy, setBusy] = React.useState(false);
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
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const today = toDateInputValue(new Date());
            const { from, to } = garminRange(await repos.cardio.lastGarminFetch(), today);
            const res = await repos.cardio.importGarmin(await fetchGarmin(from, to), today);
            setMsg({
              ok: true,
              text: res.added ? `${res.added} neue Einheit${res.added === 1 ? "" : "en"} – Distanz oben nachtragen.` : "Keine neuen Einheiten.",
            });
          } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download aria-hidden /> {busy ? "Ruft ab …" : "Von Garmin abrufen"}
      </Button>
      <p className="mt-2 text-xs text-muted">
        {last ? `Zuletzt abgerufen: ${formatDate(last)}. ` : ""}Holt alle neuen Einheiten seit dem letzten Abruf, dazu Schritte und Ruhepuls.
      </p>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-1 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
          {msg.text}
        </p>
      )}
    </Card>
  );
}

function QuickEntry() {
  const [open, setOpen] = React.useState(false);
  const init = () => {
    const now = new Date();
    return {
      type: "ergometer" as CardioType,
      date: toDateInputValue(now),
      time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      duration: "",
      km: "",
      kcal: "",
    };
  };
  const [v, setV] = React.useState(init);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof ReturnType<typeof init>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value }));

  if (!open) {
    return (
      <div>
        <Button className="w-full" onClick={() => { setV(init()); setOpen(true); }}>
          <Plus aria-hidden /> Ohne Uhr erfassen
        </Button>
        {msg?.ok && <p role="status" className="mt-1 text-sm text-success">{msg.text}</p>}
      </div>
    );
  }
  return (
    <Card>
      <h2 className="font-semibold">Ohne Uhr erfassen</h2>
      <p className="text-xs text-muted">Werte vom Display abtippen. Dauer wie angezeigt, z. B. 10:01.</p>
      <form
        className="mt-2 grid grid-cols-2 items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const duration = parseDurationInput(v.duration);
            if (duration === null) throw new Error("Dauer z. B. als 10:01 oder 40 eingeben.");
            const num = (x: string, label: string) => {
              if (!x.trim()) return undefined;
              const n = parseNumber(x);
              if (n === null) throw new Error(`${label}: bitte Zahl eingeben.`);
              return n;
            };
            const start = new Date(`${v.date}T${v.time || "00:00"}`);
            if (Number.isNaN(start.getTime())) throw new Error("Ungültiges Datum.");
            const res = await repos.cardio.save({
              startedAt: start.toISOString(),
              source: "manuell",
              type: v.type,
              durationMin: duration,
              distanceKm: num(v.km, "Distanz"),
              kcal: num(v.kcal, "kcal"),
            });
            setMsg({ ok: true, text: res.merged ? "Mit vorhandener Einheit zusammengeführt." : "Gespeichert." });
            setOpen(false);
          } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
          }
        }}
      >
        <Field label="Gerät" htmlFor="q-type" className="col-span-2">
          <Select id="q-type" value={v.type} onChange={set("type")}>
            {CARDIO_TYPES.map((t) => (
              <option key={t} value={t}>
                {CARDIO_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Datum" htmlFor="q-date">
          <Input id="q-date" type="date" value={v.date} onChange={set("date")} />
        </Field>
        <Field label="Startzeit" htmlFor="q-time">
          <Input id="q-time" type="time" value={v.time} onChange={set("time")} />
        </Field>
        <Field label="Dauer" htmlFor="q-dur">
          <Input id="q-dur" inputMode="decimal" value={v.duration} onChange={set("duration")} placeholder="10:01" />
        </Field>
        <Field label="Distanz (km)" htmlFor="q-km">
          <Input id="q-km" inputMode="decimal" value={v.km} onChange={set("km")} placeholder="4,24" />
        </Field>
        <Field label="kcal (optional)" htmlFor="q-kcal">
          <Input id="q-kcal" inputMode="numeric" value={v.kcal} onChange={set("kcal")} />
        </Field>
        <div />
        <Button type="submit" variant="primary">
          Speichern
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Abbrechen
        </Button>
        {msg && !msg.ok && (
          <p role="alert" className="col-span-2 text-sm text-danger">
            {msg.text}
          </p>
        )}
      </form>
    </Card>
  );
}

const NEEDS_DISTANCE_SINCE = 60; // Tage: ältere Einheiten ohne Distanz nicht mehr nachfragen

function DistanceRow({ s }: { s: CardioSession }) {
  const [v, setV] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const id = `dist-${s.id}`;
  const save = async (km: number) => {
    const { id: _id, createdAt: _c, updatedAt: _u, ...input } = s;
    void _id;
    void _c;
    void _u;
    await repos.cardio.update(s.id, { ...input, distanceKm: km });
  };
  return (
    <li className="px-4 py-3">
      <p className="tabular text-sm">
        <span className="font-medium">{CARDIO_TYPE_LABELS[s.type]}</span> · {formatDate(s.startedAt)}, {formatTime(s.startedAt)} ·{" "}
        {formatNumber(s.durationMin)} Min.
      </p>
      <form
        className="mt-2 flex items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const n = parseNumber(v);
            if (n === null) throw new Error("Bitte Kilometer eingeben, z. B. 4,2.");
            await save(n);
          } catch (er) {
            setErr(er instanceof Error ? er.message : "Fehler");
          }
        }}
      >
        <Field label="Distanz (km)" htmlFor={id} className="flex-1" error={err}>
          <Input id={id} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="z. B. 4,2" />
        </Field>
        <Button type="submit" size="sm" variant="primary">
          Speichern
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => save(0)} aria-label="Ohne Distanz abschliessen">
          ohne
        </Button>
      </form>
    </li>
  );
}

/** Nur Einheiten ohne Distanz; nach dem Speichern verschwinden sie aus der Liste. */
function DistanceTodo() {
  const open = useLiveQuery(async () => {
    const since = Date.now() - NEEDS_DISTANCE_SINCE * 86400000;
    return (await repos.cardio.list()).filter((s) => s.distanceKm === undefined && Date.parse(s.startedAt) >= since);
  }, []);
  if (!open || open.length === 0) return null;
  return (
    <Card className="border-warning/60 p-0">
      <h2 className="px-4 pt-3 font-semibold">Distanz nachtragen ({open.length})</h2>
      <p className="px-4 text-xs text-muted">„ohne“ = Gerät ohne Distanzanzeige (z. B. Crosstrainer).</p>
      <ul className="divide-y divide-border">
        {open.map((s) => (
          <DistanceRow key={s.id} s={s} />
        ))}
      </ul>
    </Card>
  );
}

type Period = "woche" | "monat" | "jahr" | "gesamt";

function periodStart(p: Period, now = new Date()): Date | null {
  if (p === "woche") return startOfWeek(now);
  if (p === "monat") return new Date(now.getFullYear(), now.getMonth(), 1);
  if (p === "jahr") return new Date(now.getFullYear(), 0, 1);
  return null;
}

function hm(min: number) {
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} h ${min % 60} Min.` : `${min} Min.`;
}

function Overview() {
  const [period, setPeriod] = React.useState<Period>("monat");
  const data = useLiveQuery(async () => ({ sessions: await repos.cardio.list(), z2: await repos.cardio.zone2() }), []);
  if (!data) return null;
  if (data.sessions.length === 0) {
    return <EmptyState title="Noch keine Cardio-Einheiten">Rufe deine Einheiten oben von Garmin ab.</EmptyState>;
  }
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const sum = cardioSummary(data.sessions, periodStart(period, now), end, data.z2);
  const weeks = weeklyTotals(data.sessions, 12, now).map((w) => ({ ...w, label: formatDate(w.weekStart).slice(0, 5) }));
  return (
    <Card>
      <h2 className="font-semibold">Übersicht</h2>
      <Segmented
        label="Zeitraum"
        value={period}
        onChange={setPeriod}
        className="mt-2"
        options={[
          { value: "woche", label: "Woche" },
          { value: "monat", label: "Monat" },
          { value: "jahr", label: "Jahr" },
          { value: "gesamt", label: "Gesamt" },
        ]}
      />
      <dl className="tabular mt-3 grid grid-cols-2 gap-3">
        {(
          [
            ["Distanz", `${formatNumber(sum.distanceKm)} km`],
            ["Zeit", hm(sum.minutes)],
            ["Einheiten", String(sum.sessions)],
            ["Zone 2", `${sum.zone2Sessions} Einheit${sum.zone2Sessions === 1 ? "" : "en"}`],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-xl bg-surface-2 p-3">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="text-lg font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {sum.byType.length > 0 && (
        <table className="tabular mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-normal">Art</th>
              <th className="py-1 text-right font-normal">Einh.</th>
              <th className="py-1 text-right font-normal">Zeit</th>
              <th className="py-1 text-right font-normal">km</th>
            </tr>
          </thead>
          <tbody>
            {sum.byType.map((r) => (
              <tr key={r.type} className="border-t border-border">
                <td className="py-1.5">{CARDIO_TYPE_LABELS[r.type]}</td>
                <td className="py-1.5 text-right">{r.sessions}</td>
                <td className="py-1.5 text-right">{hm(r.minutes)}</td>
                <td className="py-1.5 text-right">{formatNumber(r.distanceKm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {sum.kcal > 0 && <p className="mt-2 text-xs text-muted">{formatNumber(sum.kcal)} kcal laut Garmin – nur zur Info, ändert dein Essensziel nicht.</p>}
      <h3 className="mt-4 text-sm font-semibold">Kilometer pro Woche (12 Wochen)</h3>
      <div className="mt-2 h-44" role="img" aria-label="Kilometer pro Woche der letzten 12 Wochen">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeks} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
            <CartesianGrid stroke="#2a303a" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: "#a3acb9", fontSize: 11 }} interval={2} />
            <YAxis tick={{ fill: "#a3acb9", fontSize: 11 }} allowDecimals={false} />
            <Tooltip
              formatter={(v) => [`${formatNumber(Number(v))} km`, "Distanz"]}
              labelFormatter={(l) => `Woche ab ${l}`}
              contentStyle={{ background: "#14181f", border: "1px solid #2a303a", borderRadius: 12 }}
            />
            <Bar dataKey="km" fill="#0d9488" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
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
  const [tab, setTab] = React.useState<Tab>("uebersicht");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Cardio</h1>
      <Segmented
        label="Bereich"
        value={tab}
        onChange={setTab}
        options={[
          { value: "uebersicht", label: "Übersicht" },
          { value: "einstellungen", label: "Zone 2" },
        ]}
      />
      {tab === "uebersicht" ? (
        <>
          <GarminSync />
          <QuickEntry />
          <DistanceTodo />
          <Overview />
          <WeekCard />
        </>
      ) : (
        <Zone2Settings />
      )}
    </div>
  );
}
