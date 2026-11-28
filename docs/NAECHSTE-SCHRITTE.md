# Plan: Cardio verschlanken + offene Punkte (Supabase, Garmin) – nächste Sitzung

## Context
Der Nutzer braucht den Cardio-Bereich in der heutigen Form nicht: Die Daten sollen aus der Garmin Connect Personal API kommen; in der App bleibt nur die Eingabe der **Distanz** (Annahme: für Indoor-Einheiten wie Laufband, bei denen die Uhr keine oder eine ungenaue Distanz misst – Garmin liefert Dauer, Puls, kcal).
Offen sind ausserdem: Supabase (Login, Sync, RLS, Storage), KI-Rezeptideen.
**Wichtig:** Restlimit ~6 % → Umsetzung NICHT in dieser Sitzung, sondern am Stück in der nächsten mit vollem Limit. Heute keine Code-Änderung.

## Reihenfolge (nächste Sitzung, je eigener PR, je typecheck/lint/test/build/e2e)
### PR A – Supabase-Grundlage (Projekt `aqkyjvuplknzzynubhdo`, „Fitness“, eu-west-1)
- Migrationen: Tabellen für alle Dexie-Daten, `user_id default auth.uid()`, RLS select/insert/update/delete `user_id = auth.uid()`; privater Storage-Bucket `progress-photos` mit Ordner-Policy. `get_advisors` (security) ohne Befund.
- `@supabase/supabase-js`, Login per E-Mail-Link (optional, App läuft weiter lokal), Sync Push/Pull nach `updatedAt`, Last-write-wins, Erst-Upload. Env `NEXT_PUBLIC_SUPABASE_URL`/Publishable Key als GitHub-Action-Variablen (öffentlich, kein Secret).
### PR B – Garmin Personal API + Cardio verschlanken
- Vorab Swagger-Doku lesen (developer.garmin.com/gc-developer-program/personal/swagger-docs/) – Endpunkte für Aktivitäten und Tageswerte (Schritte, Ruhepuls) nicht raten.
- Edge Function `garmin-personal`: Secret `GARMIN_PERSONAL_API_KEY` (setzt der Nutzer selbst im Dashboard), Token-Tausch `POST personal.connectapi.garmin.com/.../personal-api-key/token` mit `Authorization: ApiKey …`, Token max. 24 h im Speicher, nie loggen. Antwortet nur dem Konto des Nutzers (erlaubte `user_id` als Secret `OWNER_USER_ID`), sonst 403.
- `GarminPersonalApiProvider` (`src/data/wearables/index.ts`) ruft die Function auf; Ergebnis → bestehende `previewImport`/`importRows` (Duplikate, Plausibilität) in `src/data/repositories/cardio.ts`; Tageswerte → `logMetric(..., "garmin")`.
- `/cardio` vereinfachen: „Von Garmin abrufen“ + Liste der Einheiten; pro Einheit nur **Distanz (km) nachtragen/ändern** (`repos.cardio.update`). Entfernen: manuelles Formular, Datei-Import-UI, Foto-Erkennung (inkl. `src/data/cardioVision.ts`, `supabase/functions/cardio-vision`), manuelle Tageswerte. Domänenlogik (Zone 2, Wochenübersicht, Dashboard) bleibt. Dexie-Tabellen bleiben (keine Datenverluste). README/Tests/E2E anpassen.
### PR C – KI-Rezeptideen (`recipe-ideas`, nur Zutatennamen + Ausschlussliste an Claude, Makros deterministisch, Bestätigung vor Speichern) – nur falls Limit reicht.

## Vom Nutzer vorher zu tun
- Garmin-Key bereithalten (Passwortmanager); Secret erst eintragen, wenn PR B es verlangt.
- Cloudflare Builds getrennt (Deploy läuft über GitHub Actions).

## Verifikation
- PR A: Login auf zwei Geräten, Training auf Gerät 1 erscheint auf Gerät 2; SQL-Test: fremde `user_id` sieht 0 Zeilen.
- PR B: „Von Garmin abrufen“ zeigt die letzten Aktivitäten, Duplikat-Hinweis bei erneutem Abruf, Distanz nachtragen speichert; Function liefert 403 für anderes Konto.
