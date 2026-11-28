// Supabase Edge Function (Deno): Garmin Connect Personal API → Aktivitäten und Tageswerte.
//
// Sicherheit / Datenschutz:
// - Nur der Besitzer (Secret OWNER_USER_ID) darf abrufen; alle anderen erhalten 403.
// - Der Personal-API-Schlüssel liegt nur als Secret GARMIN_PERSONAL_API_KEY vor, nie im Client.
// - Keine Garmin-Zugangsdaten (Benutzername/Passwort). Schlüssel jederzeit in Garmin Connect widerrufbar.
// - Es werden keine Inhalte geloggt und nichts gespeichert; die App speichert erst nach Bestätigung.
import { createClient } from "npm:@supabase/supabase-js@2";

const BASE = "https://personal.connectapi.garmin.com";
const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
const ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "https://fitness.filip-subara.workers.dev";

const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.exp - 120 > Date.now() / 1000) return cached.token;
  const key = Deno.env.get("GARMIN_PERSONAL_API_KEY");
  if (!key) throw new Error("not_configured");
  const res = await fetch(BASE + TOKEN_PATH, { method: "POST", headers: { Authorization: `ApiKey ${key}`, Accept: "*/*" } });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "key_invalid" : "token_failed");
  const token = (await res.text()).trim();
  let exp = Date.now() / 1000 + 3600;
  try {
    exp = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp ?? exp;
  } catch {
    /* Token ohne lesbares exp: 1 Stunde annehmen */
  }
  cached = { token, exp };
  return token;
}

async function garmin(path: string): Promise<unknown> {
  const res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${await accessToken()}`, Accept: "application/json" } });
  if (res.status === 401) cached = null;
  if (!res.ok) throw new Error(`garmin_${res.status}`);
  return res.json();
}

const pick = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
const ACTIVITY_KEYS = ["activityId", "activityName", "startTimeGMT", "startTimeLocal", "beginTimestamp", "duration", "elapsedDuration", "movingDuration", "distance", "calories", "averageHR", "maxHR", "activityType"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data } = await sb.auth.getUser();
  const owner = Deno.env.get("OWNER_USER_ID");
  if (!data?.user || !owner || data.user.id !== owner) return json({ error: "forbidden" }, 403);

  let body: { from?: string; to?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const { from, to } = body;
  if (!from || !to || !DATE.test(from) || !DATE.test(to) || from > to) return json({ error: "bad_request" }, 400);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (days > 31) return json({ error: "range_too_long" }, 400);

  try {
    const list = (await garmin(`/activitylist-service/activities/search/activities?start=0&limit=100&startDate=${from}&endDate=${to}`)) as unknown[];
    const activities = (Array.isArray(list) ? list : []).map((a) => {
      const p = pick(a as Record<string, unknown>, ACTIVITY_KEYS);
      const t = (a as { activityType?: { typeKey?: string } }).activityType;
      return { ...p, activityType: t?.typeKey ? { typeKey: t.typeKey } : undefined };
    });

    const stepsRaw = await garmin(`/usersummary-service/stats/steps/daily/${from}/${to}`).catch(() => []);
    const steps = (Array.isArray(stepsRaw) ? stepsRaw : []).map((s) => pick(s as Record<string, unknown>, ["calendarDate", "totalSteps"]));

    // Ruhepuls pro Tag (höchstens 14 Tage, um die API zu schonen)
    const resting: { calendarDate: string; restingHeartRate: unknown }[] = [];
    const start = Math.max(Date.parse(from), Date.parse(to) - 13 * 86400000);
    for (let t = start; t <= Date.parse(to); t += 86400000) {
      const d = new Date(t).toISOString().slice(0, 10);
      const hr = (await garmin(`/wellness-service/wellness/dailyHeartRate?date=${d}`).catch(() => null)) as Record<string, unknown> | null;
      if (hr && hr.restingHeartRate !== undefined) resting.push({ calendarDate: d, restingHeartRate: hr.restingHeartRate });
    }
    return json({ activities, steps, resting });
  } catch (e) {
    const code = e instanceof Error ? e.message : "failed";
    return json({ error: code }, code === "not_configured" || code === "key_invalid" ? 424 : 502);
  }
});
