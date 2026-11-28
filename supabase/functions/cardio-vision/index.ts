// Supabase Edge Function (Deno): Foto eines Cardio-Displays → strukturierte Werte.
// NOCH NICHT BEREITGESTELLT – wird mit dem Supabase-Schritt (Projekt, Login, RLS) deployt.
//
// Datenschutz:
// - Nur eingeloggte Nutzer (Supabase-JWT wird geprüft).
// - An das Modell geht nur das Foto, keine Profil- oder Gesundheitswerte.
// - Das Foto wird nicht gespeichert und nicht geloggt; Inhalte werden nie geloggt.
// - Schlüssel ausschliesslich als Secret (ANTHROPIC_API_KEY), nie im Code.
import { createClient } from "npm:@supabase/supabase-js@2";

const SCHEMA = {
  type: "object",
  properties: {
    device_type: { type: ["string", "null"], enum: ["laufband", "crosstrainer", "ergometer", "rudergeraet", "unbekannt", null] },
    duration_min: { type: ["number", "null"], description: "Dauer in Minuten" },
    distance_km: { type: ["number", "null"], description: "Distanz in Kilometern" },
    kcal: { type: ["number", "null"], description: "Kilokalorien laut Display" },
    avg_hr_bpm: { type: ["number", "null"], description: "Durchschnittspuls in Schlägen/Min." },
    incline_pct: { type: ["number", "null"], description: "Steigung in Prozent" },
    resistance_level: { type: ["number", "null"], description: "Widerstandsstufe" },
    speed_kmh: { type: ["number", "null"], description: "Geschwindigkeit in km/h" },
    uncertain_fields: { type: "array", items: { type: "string" } },
  },
  required: ["device_type", "duration_min", "distance_km", "kcal", "avg_hr_bpm", "incline_pct", "resistance_level", "speed_kmh", "uncertain_fields"],
  additionalProperties: false,
};

const PROMPT =
  "Lies die Werte vom Display dieses Cardio-Geräts ab. Rechne Einheiten in die Feldeinheiten um " +
  "(z. B. hh:mm:ss → Minuten, Meilen → km). Gib null zurück, wenn ein Wert fehlt oder nicht sicher lesbar ist – nie raten. " +
  "Trage unsicher gelesene Felder zusätzlich in uncertain_fields ein.";

const LIMITS: Record<string, [number, number]> = {
  duration_min: [1, 300],
  distance_km: [0, 100],
  kcal: [0, 5000],
  avg_hr_bpm: [40, 220],
  incline_pct: [-5, 40],
  resistance_level: [0, 100],
  speed_kmh: [0, 40],
};

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: user } = await supabase.auth.getUser();
  if (!user?.user) return json({ error: "unauthorized" }, 401);

  const type = req.headers.get("Content-Type") ?? "";
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return json({ error: "type" }, 415);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > 5 * 1024 * 1024) return json({ error: "size" }, 413);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5",
      max_tokens: 512,
      tools: [{ name: "cardio_werte", description: "Abgelesene Display-Werte", input_schema: SCHEMA }],
      tool_choice: { type: "tool", name: "cardio_werte" },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: type, data: btoa(bin) } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    }),
  });
  if (!res.ok) return json({ error: "upstream" }, 502);
  const out = await res.json();
  const tool = (out.content ?? []).find((c: { type: string }) => c.type === "tool_use");
  const r = (tool?.input ?? {}) as Record<string, unknown>;

  // Serverseitige Plausibilität (der Client prüft zusätzlich): Unplausibles → null + unsicher.
  const uncertain = new Set<string>(Array.isArray(r.uncertain_fields) ? r.uncertain_fields.filter((x) => typeof x === "string") : []);
  const clean: Record<string, unknown> = {};
  for (const [k, [min, max]] of Object.entries(LIMITS)) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max) clean[k] = v;
    else {
      clean[k] = null;
      if (v !== null && v !== undefined) uncertain.add(k);
    }
  }
  const dt = r.device_type;
  clean.device_type = typeof dt === "string" && ["laufband", "crosstrainer", "ergometer", "rudergeraet"].includes(dt) ? dt : null;
  clean.uncertain_fields = [...uncertain];
  return json(clean);
});
