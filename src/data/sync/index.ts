"use client";
import type { Session } from "@supabase/supabase-js";
import * as React from "react";
import { db } from "../db";
import { runSync, type SyncResult } from "./engine";
import { getSupabase, supabaseAdapter, supabaseConfigured } from "./supabase";

export interface SyncStatus {
  configured: boolean;
  email: string | null;
  running: boolean;
  lastSyncAt: string | null;
  lastResult: SyncResult | null;
  error: string | null;
}

let status: SyncStatus = { configured: supabaseConfigured(), email: null, running: false, lastSyncAt: null, lastResult: null, error: null };
const listeners = new Set<() => void>();
function set(p: Partial<SyncStatus>) {
  status = { ...status, ...p };
  listeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatus {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => status,
  );
}

let running: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  const sb = getSupabase();
  if (!sb || !status.email) return Promise.resolve();
  running ??= (async () => {
    set({ running: true, error: null });
    try {
      const res = await runSync(db, supabaseAdapter(sb));
      set({ lastResult: res, lastSyncAt: new Date().toISOString() });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Sync fehlgeschlagen." });
    } finally {
      set({ running: false });
      running = null;
    }
  })();
  return running;
}

export async function sendLoginLink(email: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Sync ist nicht eingerichtet.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Bitte eine gültige E-Mail-Adresse eingeben.");
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${window.location.origin}/einstellungen/`, shouldCreateUser: true },
  });
  if (error) throw new Error(`Login-Link konnte nicht gesendet werden: ${error.message}`);
}

/** Login mit dem 6-stelligen Code aus der Mail – funktioniert auch in der Home-Bildschirm-App. */
export async function verifyLoginCode(email: string, code: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Sync ist nicht eingerichtet.");
  const token = code.replace(/\s/g, "");
  if (!/^\d{6,10}$/.test(token)) throw new Error("Bitte den Code aus der Mail eingeben (nur Ziffern).");
  const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
  if (error) throw new Error("Code ungültig oder abgelaufen. Bitte neuen Code anfordern.");
}

/** Login mit Passwort – ohne Mail, daher ohne Versandlimit. */
export async function signInWithPassword(email: string, password: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Sync ist nicht eingerichtet.");
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error("E-Mail oder Passwort falsch.");
}

/** Passwort für das angemeldete Konto festlegen oder ändern. */
export async function setPassword(password: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Sync ist nicht eingerichtet.");
  if (password.length < 10) throw new Error("Passwort: mindestens 10 Zeichen.");
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(`Passwort konnte nicht gespeichert werden: ${error.message}`);
}

export async function signOut() {
  await getSupabase()?.auth.signOut();
}

/** Startet Login-Überwachung und automatischen Sync (beim Start, alle 2 Min. sichtbar, beim Verlassen). */
export function useSyncManager(enabled: boolean) {
  React.useEffect(() => {
    const sb = getSupabase();
    if (!sb || !enabled) return;
    const apply = (s: Session | null) => {
      const email = s?.user.email ?? null;
      const changed = email !== status.email;
      set({ email });
      if (email && changed) void syncNow();
    };
    void sb.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => apply(s));
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void syncNow();
    }, 120_000);
    const onVis = () => {
      if (document.visibilityState === "hidden") void syncNow();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      sub.subscription.unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [enabled]);
}
