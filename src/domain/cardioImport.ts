import FitParser from "fit-file-parser";
import type { CardioInput, CardioType } from "./cardio";

/** Ergebnis eines Datei-Imports (noch nicht gespeichert). */
export type ImportedActivity = Omit<CardioInput, "source"> & { source: "datei" | "garmin" };

export class ImportError extends Error {}

const round1 = (n: number) => Math.round(n * 10) / 10;

function mapType(sport?: string, subSport?: string): CardioType {
  const s = (sport ?? "").toLowerCase();
  // Sportart-Texte aus CSV (z. B. „Treadmill Running“) enthalten die Unterart im selben Feld.
  const sub = `${subSport ?? ""} ${s.replace(/\s+/g, "_")}`.toLowerCase();
  if (sub.includes("treadmill") || sub.includes("laufband") || sub.includes("indoor_running")) return "laufband";
  if (sub.includes("elliptical")) return "crosstrainer";
  if (sub.includes("indoor_rowing") || s.includes("rowing")) return "rudergeraet";
  if (sub.includes("indoor_cycling") || sub.includes("spin")) return "ergometer";
  if (s.includes("walk") || s.includes("hiking") || s.includes("gehen") || s.includes("wandern")) return "gehen";
  if (s.includes("run") || s.includes("lauf")) return "laufen";
  if (s.includes("cycl") || s.includes("bik") || s.includes("rad") || s.includes("velo")) return "velo";
  if (s.includes("elliptical") || s.includes("crosstrainer")) return "crosstrainer";
  return "andere";
}

// ---------- FIT ----------

export async function parseFit(data: ArrayBuffer, fileName = "aktivitaet.fit"): Promise<ImportedActivity[]> {
  const parser = new FitParser({ force: true, lengthUnit: "km", speedUnit: "km/h", mode: "list" });
  let fit;
  try {
    fit = await parser.parseAsync(data);
  } catch {
    throw new ImportError("Die FIT-Datei konnte nicht gelesen werden.");
  }
  const sessions = fit.sessions ?? [];
  if (sessions.length === 0) throw new ImportError("Die FIT-Datei enthält keine Aktivität (Session).");
  return sessions.map((s, i) => {
    const seconds = s.total_elapsed_time ?? s.total_timer_time ?? 0;
    const start = s.start_time instanceof Date ? s.start_time : new Date(s.start_time ?? s.timestamp ?? Date.now());
    return {
      startedAt: start.toISOString(),
      source: "datei" as const,
      type: mapType(String(s.sport ?? ""), String(s.sub_sport ?? "")),
      durationMin: round1(seconds / 60),
      distanceKm: s.total_distance !== undefined ? round1(s.total_distance) : undefined,
      kcal: s.total_calories !== undefined ? Math.round(s.total_calories) : undefined,
      avgHr: s.avg_heart_rate !== undefined ? Math.round(s.avg_heart_rate) : undefined,
      maxHr: s.max_heart_rate !== undefined ? Math.round(s.max_heart_rate) : undefined,
      rawRef: sessions.length > 1 ? `${fileName}#${i + 1}` : fileName,
    };
  });
}

// ---------- XML (GPX/TCX) ----------

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) throw new ImportError("Die Datei ist kein gültiges XML.");
  return doc;
}

/** Elemente unabhängig vom Namespace-Präfix. */
function byLocal(root: Element | Document, name: string): Element[] {
  return Array.from(root.getElementsByTagName("*")).filter((e) => e.localName === name);
}

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function parseGpx(text: string, fileName = "aktivitaet.gpx"): ImportedActivity[] {
  const doc = parseXml(text);
  const pts = byLocal(doc, "trkpt").map((p) => {
    const hr = byLocal(p, "hr")[0]?.textContent;
    const time = byLocal(p, "time")[0]?.textContent;
    return {
      lat: Number(p.getAttribute("lat")),
      lon: Number(p.getAttribute("lon")),
      time: time ? new Date(time).getTime() : NaN,
      hr: hr ? Number(hr) : undefined,
    };
  });
  const timed = pts.filter((p) => Number.isFinite(p.time));
  if (timed.length < 2) throw new ImportError("Die GPX-Datei enthält keine Trackpunkte mit Zeit.");
  let dist = 0;
  for (let i = 1; i < pts.length; i++) {
    if ([pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon].every(Number.isFinite)) dist += haversineKm(pts[i - 1], pts[i]);
  }
  const hrs = pts.map((p) => p.hr).filter((h): h is number => h !== undefined && Number.isFinite(h));
  const type = byLocal(doc, "type")[0]?.textContent ?? "";
  return [
    {
      startedAt: new Date(timed[0].time).toISOString(),
      source: "datei",
      type: mapType(type),
      durationMin: round1((timed[timed.length - 1].time - timed[0].time) / 60_000),
      distanceKm: dist > 0 ? round1(dist) : undefined,
      avgHr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : undefined,
      maxHr: hrs.length ? Math.max(...hrs) : undefined,
      rawRef: fileName,
    },
  ];
}

export function parseTcx(text: string, fileName = "aktivitaet.tcx"): ImportedActivity[] {
  const doc = parseXml(text);
  const activities = byLocal(doc, "Activity");
  if (activities.length === 0) throw new ImportError("Die TCX-Datei enthält keine Aktivität.");
  return activities.map((act, i) => {
    const laps = byLocal(act, "Lap");
    const num = (el: Element, name: string) => {
      const v = Array.from(el.children).find((c) => c.localName === name)?.textContent;
      return v !== undefined && v !== null && v !== "" ? Number(v) : undefined;
    };
    const nestedValue = (el: Element, name: string) => {
      const n = Array.from(el.children).find((c) => c.localName === name);
      const v = n ? byLocal(n, "Value")[0]?.textContent : undefined;
      return v ? Number(v) : undefined;
    };
    let seconds = 0;
    let meters = 0;
    let kcal = 0;
    let hrWeighted = 0;
    let hrSeconds = 0;
    let maxHr: number | undefined;
    for (const lap of laps) {
      const t = num(lap, "TotalTimeSeconds") ?? 0;
      seconds += t;
      meters += num(lap, "DistanceMeters") ?? 0;
      kcal += num(lap, "Calories") ?? 0;
      const avg = nestedValue(lap, "AverageHeartRateBpm");
      if (avg !== undefined) {
        hrWeighted += avg * t;
        hrSeconds += t;
      }
      const max = nestedValue(lap, "MaximumHeartRateBpm");
      if (max !== undefined) maxHr = Math.max(maxHr ?? 0, max);
    }
    const start = byLocal(act, "Id")[0]?.textContent ?? laps[0]?.getAttribute("StartTime") ?? "";
    if (!start || Number.isNaN(new Date(start).getTime())) throw new ImportError("Die TCX-Datei enthält keine Startzeit.");
    return {
      startedAt: new Date(start).toISOString(),
      source: "datei" as const,
      type: mapType(act.getAttribute("Sport") ?? ""),
      durationMin: round1(seconds / 60),
      distanceKm: meters > 0 ? round1(meters / 1000) : undefined,
      kcal: kcal > 0 ? Math.round(kcal) : undefined,
      avgHr: hrSeconds > 0 ? Math.round(hrWeighted / hrSeconds) : undefined,
      maxHr,
      rawRef: activities.length > 1 ? `${fileName}#${i + 1}` : fileName,
    };
  });
}

// ---------- CSV (Garmin Connect, Aktivitätenliste) ----------

/** CSV-Zeile mit Anführungszeichen und Komma/Semikolon als Trenner. */
function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const HEADERS: Record<string, string[]> = {
  type: ["activity type", "aktivitätstyp", "aktivitatstyp"],
  date: ["date", "datum"],
  distance: ["distance", "distanz"],
  calories: ["calories", "kalorien"],
  time: ["time", "zeit", "elapsed time", "verstrichene zeit"],
  avgHr: ["avg hr", "ø herzfrequenz", "durchschnittliche herzfrequenz", "avg heart rate"],
  maxHr: ["max hr", "maximale herzfrequenz", "max. herzfrequenz", "max heart rate"],
  title: ["title", "titel"],
};

function parseDurationMin(s: string): number | undefined {
  const m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}(?:[.,]\d+)?))?$/);
  if (!m) return undefined;
  const [h, mi, se] = m[3] !== undefined ? [Number(m[1]), Number(m[2]), Number(m[3].replace(",", "."))] : [0, Number(m[1]), Number(m[2])];
  return round1(h * 60 + mi + se / 60);
}

/** Zahl mit Komma oder Punkt als Dezimaltrennzeichen; Tausendertrennzeichen (’ ' oder ,/. vor 3 Ziffern) werden entfernt. */
function parseNum(s: string): number | undefined {
  const t = s.replace(/[’'\s]/g, "");
  if (t === "" || t === "--") return undefined;
  let n = t;
  if (/^\d{1,3}([.,]\d{3})+$/.test(n)) n = n.replace(/[.,]/g, "");
  else n = n.replace(",", ".");
  const v = Number(n);
  return Number.isFinite(v) ? v : undefined;
}

export function parseCsv(text: string, fileName = "aktivitaeten.csv"): ImportedActivity[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new ImportError("Die CSV-Datei enthält keine Aktivitäten.");
  const sep = lines[0].split(";").length > lines[0].split(",").length ? ";" : ",";
  const head = splitCsvLine(lines[0], sep).map((h) => h.toLowerCase());
  const col = (k: keyof typeof HEADERS) => head.findIndex((h) => HEADERS[k].includes(h));
  const idx = { type: col("type"), date: col("date"), distance: col("distance"), calories: col("calories"), time: col("time"), avgHr: col("avgHr"), maxHr: col("maxHr") };
  if (idx.date < 0 || idx.time < 0) throw new ImportError("CSV-Spalten „Datum“ und „Zeit“ nicht gefunden (Garmin-Connect-Export erwartet).");
  const out: ImportedActivity[] = [];
  lines.slice(1).forEach((line, i) => {
    const c = splitCsvLine(line, sep);
    const date = new Date(c[idx.date]?.replace(" ", "T") ?? "");
    const duration = parseDurationMin(c[idx.time] ?? "");
    if (Number.isNaN(date.getTime()) || duration === undefined) return;
    const get = (k: keyof typeof idx) => (idx[k] >= 0 ? parseNum(c[idx[k]] ?? "") : undefined);
    out.push({
      startedAt: date.toISOString(),
      source: "datei",
      type: mapType(idx.type >= 0 ? c[idx.type] : ""),
      durationMin: duration,
      distanceKm: get("distance"),
      kcal: get("calories") !== undefined ? Math.round(get("calories")!) : undefined,
      avgHr: get("avgHr") !== undefined ? Math.round(get("avgHr")!) : undefined,
      maxHr: get("maxHr") !== undefined ? Math.round(get("maxHr")!) : undefined,
      rawRef: `${fileName}#${i + 2}`,
    });
  });
  if (out.length === 0) throw new ImportError("Keine gültigen Zeilen in der CSV-Datei.");
  return out;
}

/** Dateityp anhand der Endung erkennen und parsen. */
export async function parseActivityFile(name: string, data: ArrayBuffer): Promise<ImportedActivity[]> {
  const ext = name.toLowerCase().split(".").pop();
  const text = () => new TextDecoder("utf-8").decode(data);
  switch (ext) {
    case "fit":
      return parseFit(data, name);
    case "gpx":
      return parseGpx(text(), name);
    case "tcx":
      return parseTcx(text(), name);
    case "csv":
      return parseCsv(text(), name);
    default:
      throw new ImportError("Unterstützt werden FIT, GPX, TCX und CSV (Export aus Garmin Connect).");
  }
}
