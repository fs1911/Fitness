import { type PhotoParseResult, parsePhotoResult } from "@/domain/cardio";

/**
 * Foto-Erkennung eines Cardio-Displays über die Supabase Edge Function `cardio-vision`.
 * An das Modell geht ausschliesslich das Foto – keine Profil- oder Gesundheitswerte.
 * Der API-Schlüssel liegt nur serverseitig. Das Ergebnis wird clientseitig erneut
 * streng validiert (Schema + Plausibilität) und muss vom Nutzer bestätigt werden.
 */
export function visionStatus(): { available: true; url: string } | { available: false; reason: string } {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) {
    return {
      available: false,
      reason: "Foto-Erkennung braucht das Backend (Supabase mit Login). Bis dahin Werte manuell eintragen.",
    };
  }
  return { available: true, url: `${base.replace(/\/$/, "")}/functions/v1/cardio-vision` };
}

export async function recognizeCardioPhoto(file: Blob, accessToken: string): Promise<PhotoParseResult> {
  const s = visionStatus();
  if (!s.available) throw new Error(s.reason);
  if (!file.type.startsWith("image/")) throw new Error("Nur Bilddateien.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Foto zu gross (max. 5 MB).");
  const res = await fetch(s.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": file.type },
    body: file,
  });
  if (!res.ok) throw new Error("Foto-Erkennung fehlgeschlagen. Bitte Werte manuell eintragen.");
  return parsePhotoResult(await res.json().catch(() => null));
}
