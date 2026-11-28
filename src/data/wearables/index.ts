import type { CardioInput } from "@/domain/cardio";
import { parseActivityFile } from "@/domain/cardioImport";

/**
 * Anbindung von Wearables und Datenquellen. Jede Quelle liefert CardioInput-Datensätze,
 * die anschliessend validiert, auf Duplikate geprüft und erst nach Bestätigung gespeichert werden.
 *
 * Apple Health / HealthKit ist bewusst NICHT umgesetzt (siehe README: später über einen
 * Capacitor-Wrapper als weiterer Provider möglich).
 */
export interface WearableProvider {
  id: "manual" | "file" | "garmin-personal-api";
  label: string;
  /** Ob die Quelle in dieser Installation nutzbar ist – mit Begründung, falls nicht. */
  status(): { available: true } | { available: false; reason: string };
}

export class ProviderUnavailableError extends Error {}

/** Manuelle Eingabe – immer verfügbar. */
export const ManualProvider = {
  id: "manual",
  label: "Manuelle Eingabe",
  status: () => ({ available: true }) as const,
  fromForm(values: Omit<CardioInput, "source">): CardioInput {
    return { ...values, source: "manuell" };
  },
} satisfies WearableProvider & Record<string, unknown>;

/** Datei-Import (FIT, GPX, TCX, CSV aus Garmin Connect) – vollständig im Browser, keine Daten verlassen das Gerät. */
export const FileImportProvider = {
  id: "file",
  label: "Datei-Import (Garmin Connect: FIT, GPX, TCX, CSV)",
  status: () => ({ available: true }) as const,
  async read(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<CardioInput[]> {
    return parseActivityFile(file.name, await file.arrayBuffer());
  },
} satisfies WearableProvider & Record<string, unknown>;

/**
 * Garmin Personal API – nur hinter Feature-Flag. Es wird kein Business-Programm beantragt,
 * kein Zugriffsschutz umgangen und es werden keine Garmin-Zugangsdaten gespeichert.
 * Ein Token läge ausschliesslich verschlüsselt serverseitig (Supabase) und wäre widerrufbar.
 * Solange Flag oder Backend fehlen, gibt es eine klare Meldung und den Rückfall auf den Datei-Import.
 */
export const GarminPersonalApiProvider = {
  id: "garmin-personal-api",
  label: "Garmin-Verbindung",
  status() {
    if (process.env.NEXT_PUBLIC_FEATURE_GARMIN_API !== "1") {
      return { available: false, reason: "Garmin-Verbindung ist nicht aktiviert – bitte den Datei-Import nutzen." } as const;
    }
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      return {
        available: false,
        reason: "Für die Garmin-Verbindung fehlt das Backend (Supabase). Bis dahin den Datei-Import nutzen.",
      } as const;
    }
    return { available: true } as const;
  },
  async fetchActivities(): Promise<CardioInput[]> {
    const s = GarminPersonalApiProvider.status();
    if (!s.available) throw new ProviderUnavailableError(s.reason);
    // Der Abruf läuft über die Edge Function `garmin-personal` (noch nicht bereitgestellt).
    throw new ProviderUnavailableError("Garmin-Verbindung ist noch nicht eingerichtet – bitte den Datei-Import nutzen.");
  },
} satisfies WearableProvider & Record<string, unknown>;

export const PROVIDERS: WearableProvider[] = [ManualProvider, FileImportProvider, GarminPersonalApiProvider];
