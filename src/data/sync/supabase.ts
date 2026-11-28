import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { RemoteAdapter, RemoteRow } from "./engine";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const BUCKET = "user-files";

let client: SupabaseClient | null = null;

/** Supabase ist optional: ohne Konfiguration läuft die App rein lokal. */
export function supabaseConfigured(): boolean {
  return Boolean(URL && KEY);
}

export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfigured() || typeof window === "undefined") return null;
  client ??= createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}

export function supabaseAdapter(sb: SupabaseClient): RemoteAdapter {
  return {
    async userId() {
      const { data, error } = await sb.auth.getUser();
      if (error || !data.user) throw new Error("Nicht angemeldet.");
      return data.user.id;
    },
    async pull(since) {
      const out: RemoteRow[] = [];
      const page = 1000;
      for (let from = 0; ; from += page) {
        let q = sb.from("sync_records").select("tbl,id,data,deleted,updated_at").order("updated_at").order("tbl").order("id");
        if (since) q = q.gt("updated_at", since);
        const { data, error } = await q.range(from, from + page - 1);
        if (error) throw new Error(`Abruf fehlgeschlagen: ${error.message}`);
        out.push(...(data as RemoteRow[]));
        if (data.length < page) return out;
      }
    },
    async push(rows) {
      const { error } = await sb.from("sync_records").upsert(rows, { onConflict: "user_id,tbl,id" });
      if (error) throw new Error(`Hochladen fehlgeschlagen: ${error.message}`);
    },
    async uploadBlob(path, data, mimeType) {
      const { error } = await sb.storage.from(BUCKET).upload(path, new Blob([data], { type: mimeType }), { upsert: true, contentType: mimeType });
      if (error) throw new Error(`Bild-Upload fehlgeschlagen: ${error.message}`);
    },
    async downloadBlob(path) {
      const { data, error } = await sb.storage.from(BUCKET).download(path);
      if (error || !data) throw new Error(`Bild-Download fehlgeschlagen: ${error?.message ?? "leer"}`);
      return data.arrayBuffer();
    },
    async removeBlob(path) {
      await sb.storage.from(BUCKET).remove([path]);
    },
  };
}
