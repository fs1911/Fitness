import { type GarminImport, mapGarminResponse } from "@/domain/garmin";
import { getSupabase } from "../sync/supabase";

/**
 * Garmin Connect Personal API über die Edge Function `garmin-personal`.
 * Der Schlüssel liegt nur als Supabase-Secret; die Function antwortet nur dem Besitzer-Konto.
 * Kein Business-Programm, keine Garmin-Zugangsdaten, Schlüssel in Garmin Connect widerrufbar.
 * Apple Health / HealthKit ist bewusst nicht umgesetzt (siehe README).
 */
const ERRORS: Record<string, string> = {
  forbidden: "Garmin-Abruf ist nur für das eigene Konto freigeschaltet.",
  not_configured: "Garmin-Schlüssel fehlt in Supabase (Secret GARMIN_PERSONAL_API_KEY).",
  key_invalid: "Garmin-Schlüssel ungültig oder abgelaufen. In Garmin Connect neuen Schlüssel erzeugen und in Supabase ersetzen.",
  range_too_long: "Höchstens 31 Tage auf einmal.",
};

export async function fetchGarmin(from: string, to: string): Promise<GarminImport> {
  const sb = getSupabase();
  if (!sb) throw new Error("Sync ist nicht eingerichtet.");
  const { data: session } = await sb.auth.getSession();
  if (!session.session) throw new Error("Für Garmin bitte zuerst unter Einstellungen anmelden.");
  const { data, error } = await sb.functions.invoke("garmin-personal", { body: { from, to } });
  if (error) {
    let code = "";
    try {
      code = (await (error as { context?: Response }).context?.json())?.error ?? "";
    } catch {
      /* keine JSON-Antwort */
    }
    throw new Error(ERRORS[code] ?? "Garmin ist gerade nicht erreichbar. Bitte später erneut versuchen.");
  }
  return mapGarminResponse(data);
}
