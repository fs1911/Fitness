// @vitest-environment jsdom
import FitParser, { FitBaseType, FitEncoder } from "fit-file-parser";
import { describe, expect, it } from "vitest";
import {
  cardioWeek,
  isDuplicate,
  isZone2,
  mergeCardio,
  parsePhotoResult,
  zone2Bounds,
  type CardioInput,
} from "@/domain/cardio";
import { ImportError, parseActivityFile, parseCsv, parseFit, parseGpx, parseTcx } from "@/domain/cardioImport";

function fitFixture(start: Date) {
  const enc = new FitEncoder();
  const ts = FitEncoder.toFitTimestamp(start);
  enc.writeMessage(0, [
    { number: 0, size: 1, baseType: FitBaseType.Enum, value: 4 }, // file_id.type = activity
    { number: 4, size: 4, baseType: FitBaseType.Uint32, value: ts },
  ]);
  enc.writeMessage(18, [
    { number: 253, size: 4, baseType: FitBaseType.Uint32, value: ts + 2400 },
    { number: 2, size: 4, baseType: FitBaseType.Uint32, value: ts },
    { number: 5, size: 1, baseType: FitBaseType.Enum, value: 1 }, // running
    { number: 6, size: 1, baseType: FitBaseType.Enum, value: 1 }, // treadmill
    { number: 7, size: 4, baseType: FitBaseType.Uint32, value: 2400 * 1000 }, // 40 Min.
    { number: 9, size: 4, baseType: FitBaseType.Uint32, value: 500000 }, // 5000 m
    { number: 11, size: 2, baseType: FitBaseType.Uint16, value: 410 },
    { number: 16, size: 1, baseType: FitBaseType.Uint8, value: 124 },
    { number: 17, size: 1, baseType: FitBaseType.Uint8, value: 141 },
  ]);
  const bytes = enc.close();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe("Datei-Import", () => {
  it("FIT: Session wird gelesen", async () => {
    expect(FitParser).toBeDefined();
    const start = new Date("2026-11-20T07:00:00Z");
    const [a] = await parseFit(fitFixture(start), "lauf.fit");
    expect(a).toMatchObject({ type: "laufband", durationMin: 40, distanceKm: 5, kcal: 410, avgHr: 124, maxHr: 141, rawRef: "lauf.fit" });
    expect(a.startedAt).toBe(start.toISOString());
  });
  it("FIT: kaputte Datei → verständlicher Fehler", async () => {
    await expect(parseFit(new Uint8Array([1, 2, 3]).buffer)).rejects.toBeInstanceOf(ImportError);
  });

  it("GPX: Dauer, Distanz, Puls", () => {
    const gpx = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
      <trk><type>walking</type><trkseg>
        <trkpt lat="47.3769" lon="8.5417"><time>2026-11-20T07:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>110</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
        <trkpt lat="47.3859" lon="8.5417"><time>2026-11-20T07:15:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>120</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
        <trkpt lat="47.3949" lon="8.5417"><time>2026-11-20T07:30:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>130</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      </trkseg></trk></gpx>`;
    const [a] = parseGpx(gpx);
    expect(a.type).toBe("gehen");
    expect(a.durationMin).toBe(30);
    expect(a.distanceKm).toBe(2); // 2 × 0,009° Breite ≈ 2 km
    expect(a.avgHr).toBe(120);
    expect(a.maxHr).toBe(130);
  });
  it("GPX ohne Zeit → Fehler", () => {
    expect(() => parseGpx(`<gpx><trk><trkseg><trkpt lat="1" lon="1"/></trkseg></trk></gpx>`)).toThrow(ImportError);
  });

  it("TCX: Runden werden summiert, Puls zeitgewichtet", () => {
    const tcx = `<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities>
      <Activity Sport="Biking"><Id>2026-11-21T08:00:00Z</Id>
        <Lap StartTime="2026-11-21T08:00:00Z"><TotalTimeSeconds>1200</TotalTimeSeconds><DistanceMeters>8000</DistanceMeters><Calories>200</Calories>
          <AverageHeartRateBpm><Value>120</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>135</Value></MaximumHeartRateBpm></Lap>
        <Lap StartTime="2026-11-21T08:20:00Z"><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>4000</DistanceMeters><Calories>100</Calories>
          <AverageHeartRateBpm><Value>132</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>140</Value></MaximumHeartRateBpm></Lap>
      </Activity></Activities></TrainingCenterDatabase>`;
    const [a] = parseTcx(tcx);
    expect(a).toMatchObject({ type: "velo", durationMin: 30, distanceKm: 12, kcal: 300, avgHr: 124, maxHr: 140 });
  });

  it("CSV aus Garmin Connect (englisch, Komma)", () => {
    const csv = `Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR
"Treadmill Running","2026-11-22 18:00:00",false,"Laufband","5.00","1,050","00:45:30","128","150"
"Walking","2026-11-23 12:00:00",false,"Spaziergang","3.20","210","40:00","105","118"`;
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ type: "laufband", distanceKm: 5, kcal: 1050, durationMin: 45.5, avgHr: 128, maxHr: 150 });
    expect(rows[1]).toMatchObject({ type: "gehen", durationMin: 40 });
  });
  it("CSV deutsch mit Semikolon", () => {
    const csv = `Aktivitätstyp;Datum;Titel;Distanz;Kalorien;Zeit;Ø Herzfrequenz;Maximale Herzfrequenz
Laufen;2026-11-22 18:00:00;Lauf;7,5;620;00:42:00;140;160`;
    expect(parseCsv(csv)[0]).toMatchObject({ type: "laufen", distanceKm: 7.5, kcal: 620, durationMin: 42, avgHr: 140 });
  });
  it("Unbekannte Endung → Fehler", async () => {
    await expect(parseActivityFile("x.pdf", new ArrayBuffer(1))).rejects.toThrow(/FIT, GPX, TCX und CSV/);
  });
});

describe("Duplikate", () => {
  const base: CardioInput = { startedAt: "2026-11-20T07:00:00.000Z", source: "manuell", type: "laufband", durationMin: 40 };
  it("Start ±2 Min. und ähnliche Dauer", () => {
    expect(isDuplicate(base, { ...base, startedAt: "2026-11-20T07:01:30.000Z", durationMin: 42 })).toBe(true);
    expect(isDuplicate(base, { ...base, startedAt: "2026-11-20T07:03:00.000Z" })).toBe(false);
    expect(isDuplicate(base, { ...base, durationMin: 60 })).toBe(false);
  });
  it("Zusammenführen ergänzt fehlende Werte, überschreibt keine", () => {
    const m = mergeCardio({ ...base, kcal: 300 }, { ...base, source: "datei", kcal: 999, avgHr: 125, rawRef: "a.fit" });
    expect(m.kcal).toBe(300);
    expect(m.avgHr).toBe(125);
    expect(m.rawRef).toBe("a.fit");
  });
});

describe("Foto-Erkennung: Antwortprüfung", () => {
  it("gültige Werte werden übernommen", () => {
    const r = parsePhotoResult({
      device_type: "laufband",
      duration_min: 35.04,
      distance_km: 4.2,
      kcal: 380,
      avg_hr_bpm: 126,
      incline_pct: 3,
      resistance_level: null,
      speed_kmh: 7.2,
      uncertain_fields: ["kcal"],
    });
    expect(r.values).toMatchObject({ type: "laufband", durationMin: 35, distanceKm: 4.2, kcal: 380, avgHr: 126 });
    expect(r.values.resistance).toBeUndefined();
    expect(r.uncertain).toEqual(["kcal"]);
  });
  it("unplausible Werte werden zu leeren Feldern", () => {
    const r = parsePhotoResult({
      device_type: "unbekannt",
      duration_min: 900,
      distance_km: 4,
      kcal: null,
      avg_hr_bpm: 20,
      incline_pct: null,
      resistance_level: null,
      speed_kmh: null,
    });
    expect(r.values.durationMin).toBeUndefined();
    expect(r.values.avgHr).toBeUndefined();
    expect(r.values.type).toBeUndefined();
    expect(r.rejected).toEqual(["duration_min", "avg_hr_bpm"]);
  });
  it("ungültiges JSON oder Schema → alles leer", () => {
    expect(parsePhotoResult("kein json").values).toEqual({});
    expect(parsePhotoResult({ duration_min: "40" }).values).toEqual({});
  });
});

describe("Zone 2 und Woche", () => {
  it("60–70 % von 220 − Alter, anpassbar", () => {
    expect(zone2Bounds(34)).toEqual({ maxHr: 186, low: 112, high: 130 });
    expect(zone2Bounds(34, 65, 75)).toEqual({ maxHr: 186, low: 121, high: 140 });
    expect(isZone2(120, { low: 112, high: 130 })).toBe(true);
    expect(isZone2(140, { low: 112, high: 130 })).toBe(false);
    expect(isZone2(undefined, { low: 112, high: 130 })).toBeNull();
  });
  it("Wochenübersicht", () => {
    const weekStart = new Date(2026, 10, 23); // Montag
    const w = cardioWeek(
      [
        { startedAt: new Date(2026, 10, 24, 7).toISOString(), durationMin: 40, avgHr: 120, kcal: 350 },
        { startedAt: new Date(2026, 10, 25, 7).toISOString(), durationMin: 20, avgHr: 120 }, // zu kurz
        { startedAt: new Date(2026, 10, 26, 7).toISOString(), durationMin: 45, avgHr: 150, kcal: 500 }, // zu hoch
        { startedAt: new Date(2026, 10, 20, 7).toISOString(), durationMin: 45, avgHr: 120 }, // Vorwoche
      ],
      [
        { id: "2026-11-23", steps: 8000, restingHr: 62 },
        { id: "2026-11-24", steps: 10000, restingHr: 60 },
        { id: "2026-11-18", restingHr: 66 },
      ],
      weekStart,
      { low: 112, high: 130 },
    );
    expect(w).toMatchObject({ zone2Sessions: 1, sessions: 3, totalMinutes: 105, avgSteps: 9000, stepDays: 2, restingHrAvg: 61, restingHrPrevAvg: 66, kcal: 850 });
  });
});
