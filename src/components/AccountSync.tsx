"use client";
import { Cloud, LogOut, RefreshCw } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { formatDateTime } from "@/domain/format";
import { sendLoginLink, setPassword, signInWithPassword, signOut, syncNow, useSyncStatus, verifyLoginCode } from "@/data/sync";

/** Login per E-Mail-Link und Sync-Status. Ohne Login bleibt alles lokal. */
export function AccountSync() {
  const s = useSyncStatus();
  const [email, setEmail] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [pw, setPw] = React.useState("");
  const [mode, setMode] = React.useState<"passwort" | "code">("passwort");
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);

  if (!s.configured) {
    return (
      <Card>
        <p className="text-sm text-muted">Sync ist in dieser Version nicht eingerichtet. Alle Daten bleiben auf diesem Gerät.</p>
      </Card>
    );
  }

  if (!s.email) {
    return (
      <Card className="space-y-3">
        <p className="text-sm">
          Mit Login werden deine Daten verschlüsselt übertragen und privat in deinem Konto gespeichert (nur du hast Zugriff). So
          sind sie auf mehreren Geräten verfügbar und gesichert. Ohne Login funktioniert alles weiter lokal.
        </p>
        {mode === "passwort" ? (
          <form
            className="space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await signInWithPassword(email.trim(), pw);
                setMsg(null);
              } catch (err) {
                setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
              }
            }}
          >
            <Field label="E-Mail" htmlFor="acc-email">
              <Input id="acc-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Passwort" htmlFor="acc-pw">
              <Input id="acc-pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </Field>
            <Button type="submit" variant="primary" className="w-full">
              Anmelden
            </Button>
            <button type="button" className="text-sm text-accent" onClick={() => setMode("code")}>
              Noch kein Passwort? Mit Code aus der Mail anmelden
            </button>
          </form>
        ) : (
          <>
        <form
            className="space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await sendLoginLink(email.trim());
                setSent(true);
                setMsg({ ok: true, text: "Mail gesendet. Code aus der Mail unten eintragen." });
              } catch (err) {
                setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
              }
            }}
          >
            <Field label="E-Mail" htmlFor="acc-email">
              <Input id="acc-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" variant="primary" className="w-full">
              {sent ? "Neuen Code senden" : "Login-Code senden"}
            </Button>
          </form>
          {sent && (
            <form
              className="space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await verifyLoginCode(email.trim(), code);
                  setMsg(null);
                } catch (err) {
                  setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
                }
              }}
            >
              <Field label="Code aus der Mail" htmlFor="acc-code">
                <Input id="acc-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
              </Field>
              <Button type="submit" variant="primary" className="w-full">
                Anmelden
              </Button>
            </form>
          )}
            <button type="button" className="text-sm text-accent" onClick={() => setMode("passwort")}>
              Mit Passwort anmelden
            </button>
          </>
        )}
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
            {msg.text}
          </p>
        )}
      </Card>
    );
  }

  return (
    <Card className="space-y-3">
      <p className="flex items-center gap-2 text-sm">
        <Cloud className="size-4 text-accent" aria-hidden /> Angemeldet als <span className="font-medium">{s.email}</span>
      </p>
      <p className="text-sm text-muted" role="status">
        {s.running
          ? "Synchronisiere …"
          : s.error
            ? `Fehler: ${s.error}`
            : s.lastSyncAt
              ? `Zuletzt synchronisiert: ${formatDateTime(s.lastSyncAt)}`
              : "Noch nicht synchronisiert."}
      </p>
      <p className="text-xs text-muted">
        Automatisch beim Start, alle 2 Minuten und beim Verlassen der App. Bei gleichzeitigen Änderungen auf zwei Geräten gewinnt die
        noch nicht hochgeladene Änderung.
      </p>
      <PasswordForm />
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => syncNow()} disabled={s.running}>
          <RefreshCw aria-hidden /> Jetzt
        </Button>
        <Button variant="ghost" onClick={() => signOut()}>
          <LogOut aria-hidden /> Abmelden
        </Button>
      </div>
    </Card>
  );
}

function PasswordForm() {
  const [pw, setPw] = React.useState("");
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      className="space-y-2 border-t border-border pt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await setPassword(pw);
          setPw("");
          setMsg({ ok: true, text: "Passwort gespeichert. Auf weiteren Geräten mit E-Mail und Passwort anmelden." });
        } catch (err) {
          setMsg({ ok: false, text: err instanceof Error ? err.message : "Fehler" });
        }
      }}
    >
      <Field label="Passwort festlegen / ändern" htmlFor="acc-newpw" hint="Mindestens 10 Zeichen. Damit meldest du dich ohne Mail an.">
        <Input id="acc-newpw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <Button type="submit" className="w-full">
        Passwort speichern
      </Button>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`}>
          {msg.text}
        </p>
      )}
    </form>
  );
}
