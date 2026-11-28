# Zweier-Split – Cybex Training

Mobile-first Web-App für persönliches Krafttraining mit genau zwei Einheiten:

- **Training A – Oberkörper:** Brust, Rücken, Schultern, Nacken, Bizeps, Trizeps
- **Training B – Beine und Bauch:** Beine, Rückenstrecker, Bauch

Trainings durchführen, Sätze erfassen, automatisch speichern, Fortschritt pro Übung und Gerät verfolgen. Oberfläche auf Deutsch (Schweizer Schreibweise), Dark Mode als Standard.

> **Wichtig:** Alle Daten liegen **nur lokal in diesem Browser auf diesem Gerät** (IndexedDB). Es gibt keine Cloud-Synchronisierung. Wird der Browserspeicher gelöscht – oder löscht Safari/iOS Website-Daten nach längerer Nichtnutzung –, sind die Daten weg. **Regelmässig unter Einstellungen → Datensicherung ein JSON-Backup erstellen.** Die App zum Home-Bildschirm hinzuzufügen und den „dauerhaften Speicher“ zu erlauben, senkt das Risiko.

## Start

Voraussetzung: Node.js ≥ 20.

```bash
npm install
npm run dev          # Entwicklung: http://localhost:3000
npm run build        # Statischer Export nach ./out
npm start            # ./out lokal ausliefern (http://localhost:3000)
```

Der Build ist eine rein statische Seite (`output: "export"`). `./out` kann auf jedem Webserver bzw. Static Hosting (Netlify, Vercel, GitHub Pages, eigener Server) liegen. Für die Installation als App auf dem Handy wird HTTPS benötigt.

### Hosting auf Cloudflare Workers

`wrangler.jsonc` liefert `./out` als statische Assets über den Worker `fitness` aus (kein Worker-Code).

- **Automatisch über GitHub (empfohlen):** Cloudflare-Dashboard → Workers & Pages → `fitness` → Settings → Build → Repository `fs1911/Fitness` verbinden. Build command `npm run build`, Deploy command `npx wrangler deploy`, Root directory `/`, Branch = der Branch, der live gehen soll.
- **Manuell:** `npx wrangler login`, danach `npm run deploy`.

Die Daten liegen pro Domain im Browser. Wechselst du später die Adresse (z. B. von `*.workers.dev` auf eine eigene Domain), startet die App dort leer → vorher Backup exportieren und danach importieren.

### Qualitätssicherung

```bash
npm run typecheck    # TypeScript
npm run lint         # ESLint
npm test             # Vitest: Domänenlogik + Datenschicht (fake-indexeddb)
npm run build && npm run test:e2e   # Playwright gegen den statischen Build
```

## Trainingsprogramm (4 Tage)

- **Wochenplan** (Einstellungen → Programm, frei änderbar): Mo A, Di B, Mi Zone-2-Cardio optional, Do A, Fr B, Sa/So frei. Die Startseite schlägt das Training des Tages vor; A oder B lässt sich jederzeit frei starten.
- **Vorlagen** gemäss `src/data/seed/planV2.ts` (Reihenfolge, Sätze, Wiederholungsbereich, Pause). Die Migration `migration:plan-v2` baut bestehende Vorlagen um: gleiche Übungen behalten ihre IDs und damit ihre Historie, eigene Übungen bleiben am Ende erhalten, eine bewusst gewählte Variante (z. B. Latzug am Kabel) bleibt Standard. Neue Geräte ohne bekannte Marke tragen „Marke noch nicht hinterlegt“.
- **Satz-Log:** Gewicht (kg), Wiederholungen, RIR (Wiederholungen im Tank, 0–5), Notiz, Aufwärmsatz.
- **Doppelte Progression** (`src/domain/program.ts`): Haben in der letzten Durchführung alle Arbeitssätze die obere Wiederholungszahl erreicht, schlägt die Übungskarte die nächste Gewichtsstufe vor (Abstufung des Geräts, sonst Standard-Stufe aus den Einstellungen). Sonst: Gewicht halten, Wiederholungen steigern.
- **Programmphasen:** Programmstart in den Einstellungen (bei der Umstellung = Tag der Umstellung). Wochen 1–2 und Deload-Wochen mit je einem Satz weniger; Deload nach 6–8 Wochen (Standard 7) mit Hinweis auf ca. 10 % weniger Gewicht und Erinnerung eine Woche vorher.
- **Übungsbibliothek** (Trainingsplan → Übungsbibliothek): Grundregeln (Tempo 2-1-3, Drehachse, RIR), Ausführungshinweise je Übung, persönliche Geräteeinstellungen.
- **Auswertung** (Fortschritt): Arbeitssätze und Volumen pro Muskelgruppe für diese/letzte Woche, Streak (Wochen in Folge mit allen geplanten Trainings), Verlauf und Bestwerte pro Übung.

## Ernährung: Profil und Ziele

- **Profil** (Ernährung → einrichten, später „Profil“): Geschlecht, Geburtsjahr, Grösse, Gewicht, Zielgewicht, Aktivitätsfaktor, Defizit, Protein pro kg Zielgewicht, Fettbereich, Mahlzeitenverteilung. Gespeichert in IndexedDB (Tabelle `profile`, Dexie-Schema v2) und im JSON-Backup; nie im Code und nie an KI-Dienste.
- **Berechnung** (`src/domain/energy.ts`): Grundumsatz nach Mifflin-St Jeor, Gesamtumsatz = Grundumsatz × Aktivitätsfaktor, Ziel = Gesamtumsatz − Defizit (auf 10 kcal gerundet), Protein = g/kg × Zielgewicht, Fett = Mitte des Bereichs, Kohlenhydrate = Rest. Verteilung auf 2 Mahlzeiten (Standard Mittag 55 % kcal / 48 % Protein, Abend Rest). Warnungen bei Defizit > 25 %, Ziel unter Grundumsatz oder sehr wenig Kohlenhydraten.
- **Hinweis:** Vor dem Start ärztlicher Check (Blutdruck, Blutzucker, Blutfette). Die App stellt keine Diagnosen.
- **Navigation:** Heute · Training · Ernährung · Fortschritt · Mehr (Verlauf, Geräte, Einstellungen).

## Ernährung: Zutaten, Vorlieben und Gerichte-Generator

- **Zutatendatenbank** (`src/data/seed/ingredients.ts`, Dexie v3 `ingredients`): ca. 40 Zutaten mit kcal/Protein/KH/Fett pro 100 g Rohgewicht, Packungsgrösse, Supermarkt-Abteilung, Haltbarkeit gekocht, „frisch besser“, Garmethode/-zeit und Portionsgrenzen. **Generische Richtwerte** (gerundet), keine produktspezifischen Migros-/Coop-Angaben. Eigene Zutaten mit Etikettwerten lassen sich ergänzen (Plausibilitätsprüfung kcal ↔ Makros).
- **Lieblingsliste** (`foodPrefs`): Zutaten und ganze Lieblingsgerichte, Favorit-Markierung. Start mit den Beispielen aus der Vorgabe.
- **Ausschlussliste** (`exclusions`, Standard: Zucchetti, Aubergine, Champignons, Magerquark, Nüsse, Skyr, Haferflocken, Porridge, Lachs). Prüfung mit Synonymen (z. B. Nüsse → Mandel, Haselnuss), hart im Code: vor der Auswahl, beim Hinzufügen von Favoriten/eigenen Zutaten und als letzte Kontrolle jedes Generator-Ergebnisses.
- **Generator** (`src/domain/mealGenerator.ts`, deterministisch mit Seed): wählt Protein, Kohlenhydrat und Gemüse aus der Lieblingsliste (mittags nur gegarte Proteine), löst die Rohgewichte für Protein, Kohlenhydrate und Fett (Öl als Fettquelle), rundet und akzeptiert nur Ergebnisse mit allen Werten innerhalb ±5 % und höchstens 30 Min. aktiver Zeit. Gleiche Protein/Kohlenhydrat-Kombination höchstens 2× in 7 Tagen. Rezeptdetails: Zutaten mit Rohgewichten, Würzvorschlag, Schritte mit Zeitplan (lange Garzeiten zuerst, Rest parallel), Haltbarkeit und „meal-prep-tauglich“.
- **Abend-Standardvorlage** (`mealTemplates`): 500 g Hüttenkäse, 100 g Bündnerfleisch, Vollkornbrot, Gurke, Cherrytomaten, Banane, Honig; Brot und Banane werden auf kcal und Kohlenhydrate angepasst. Abweichungen bei Protein/Fett werden angezeigt, nicht versteckt.
- **Bearbeiten:** behalten (sperren), tauschen (andere Kombination), Portion 80–120 %, Favorit. Tagesplan in `mealPlans`, Gerichte in `dishes`; Makros werden immer aus den gespeicherten Rohgewichten berechnet.
- **KI-Rezeptideen** folgen mit dem Supabase-Backend; der regelbasierte Generator funktioniert ohne Schlüssel.

## Meal-Prep-Planer

Erreichbar über **Mehr → Meal-Prep**.

- **Rhythmus** (konfigurierbar, `UserSettings.prepSessions`): Standard Sonntag kochen → Montag/Dienstag, Dienstag → Mittwoch/Donnerstag, Donnerstag → Freitag. Der Zyklus startet jeden Sonntag. Tage ohne Kochsession (Standard Sa/So) sind **Freestyle**: keine Mahlzeiten, keine Einkaufspositionen; die Sonntag-Kochsession für Mo/Di bleibt.
- **Wochenplan** (`src/data/mealPrepService.ts`, Logik in `src/domain/mealPrep.ts`): pro Kochsession und Mahlzeit ein Gericht für alle Verzehrtage. Vorgekochte Gerichte (mehr als 1 Tag) müssen meal-prep-tauglich sein und mindestens bis zum letzten Verzehrtag halten; „frisch besser“ wird nur für den 1-Tages-Kochtag gewählt oder gekennzeichnet. Abendessen standardmässig aus der Vorlage (umschaltbar auf Generator). Einzelne Gerichte tauschen oder sperren; „Woche neu planen“ lässt Gesperrtes stehen.
- **Kochsession:** kombinierte Rohmengen (doppelt für 2 Tage, einfach für 1 Tag), Ablauf mit langen Garzeiten zuerst und parallelen Schritten, Timer für passive Schritte, abhakbare Schritte (`prepProgress`), Behälter-Zuordnung („Behälter 1: Montag-Mittag“). Rohes und Fertiges (z. B. Gurke, Hüttenkäse) wird nicht vorgekocht, sondern als „frisch dazu“ ausgewiesen.
- **Einkaufsliste:** nur Planungstage, nach Supermarkt-Abteilung, summiert und auf Packungen gerundet; Vorräte abhakbar (`shoppingChecks`); Export als Text (kopieren/Datei) und PDF über die Druckansicht.
- **Makro-Kontrolle:** pro Tag kcal/Protein/KH/Fett gegenüber dem Tagesziel, Warnung ab mehr als 5 % Abweichung.
- **Freestyle-Schnell-Log** (`freestyleLogs`, optional): leicht (≈ 80 % des Tagesziels), normal (100 %), schwer (≈ 130 %) oder freie kcal. Ohne Eintrag rechnet die App mit dem Tagesziel. Hinweis, dass Freestyle-Tage die Wirkung verringern können.

## Fortschritt: Körper und Anpassung

Erreichbar über **Fortschritt → Körper**; Übersicht auf der Startseite (Heute · Woche · Trend).

- **Morgengewicht** (`weightLogs`, ein Wert pro Tag) mit 7-Tage-Schnitt und Trendlinie (lineare Regression der letzten 4 Wochen, kg pro Woche).
- **Umfänge** (Taille, Brust, Oberarm) alle 2 Wochen und **Fotos** alle 4 Wochen mit Fälligkeitshinweis. Fotos liegen privat in IndexedDB (und im Backup), werden nie an KI-Dienste geschickt; nach dem Supabase-Login folgt der private Storage.
- **Anpassungsregel** (`src/domain/bodyProgress.ts`): frühestens nach 2 Wochen Messungen (mind. 3 pro Woche) und 2 Wochen nach der letzten Anpassung. Wochenschnitt der letzten 7 Tage gegenüber den 7 Tagen davor: Abnahme < 0,7 kg → ca. −175 kcal (150–200), > 1,5 kg → ca. +175 kcal, jeweils konkret als Rohgewicht der ersten Kohlenhydrat-Lieblingszutat (z. B. „−50 g Reis (roh) pro Tag“). Übernehmen oder Ablehnen ist Pflicht; übernommene Werte landen als `kcalAdjustment` im Profil und wirken nur auf die geplanten Mahlzeiten (über die Kohlenhydrate). Verlauf in `adjustments`.
- **Dashboard:** Heute (geplantes Training, Mahlzeiten, Gewicht), Woche (Trainings, Arbeitssätze, Kalorienziel, Zone 2, Cardio-Minuten, Schritte), Trend (Gewicht, Kraft, Taille).

## Cardio und Wearables

Erreichbar über **Mehr → Cardio**.

- **Datenmodell** (Dexie v6): `cardioSessions` (Start, Quelle Foto/Datei/Garmin/manuell, Gerät/Art, Dauer, Distanz, kcal, Ø/max. Puls, Steigung, Widerstand, Tempo, Notiz, Rohdaten-Referenz) und `dailyMetrics` (pro Tag Schritte, Ruhepuls, Schlaf). Beide im Backup (ältere Backups bleiben gültig).
- **Plausibilität** für alle Quellen (`src/domain/cardio.ts`): Dauer 1–300 Min., Distanz 0–100 km, Puls 40–220, kcal 0–5000, Ruhepuls 30–120, Schritte 0–100'000.
- **Wearable-Schnittstelle** (`src/data/wearables`): `WearableProvider` mit `ManualProvider`, `FileImportProvider` und `GarminPersonalApiProvider`.
  - **Datei-Import** aus Garmin Connect: FIT (via `fit-file-parser`), GPX und TCX (DOMParser), CSV der Aktivitätenliste (englische und deutsche Spaltennamen, Komma oder Semikolon). Läuft komplett im Browser. Vor dem Speichern gibt es eine Vorschau.
  - **Duplikaterkennung:** gleicher Start ±2 Min. und ähnliche Dauer (±max(2 Min., 10 %)). Duplikate werden zusammengeführt: vorhandene Werte bleiben, fehlende werden ergänzt, Rohdaten-Referenzen kombiniert.
  - **Garmin Personal API:** nur hinter dem Feature-Flag `NEXT_PUBLIC_FEATURE_GARMIN_API=1` und mit Backend. Ohne beides gibt es eine klare Meldung und den Verweis auf den Datei-Import. Kein Business-Programm, keine Umgehung von Zugriffsschutz, keine Speicherung von Garmin-Zugangsdaten; ein Token läge nur verschlüsselt serverseitig und wäre widerrufbar.
- **Foto-Erkennung:** Client (`src/data/cardioVision.ts`) und Edge Function (`supabase/functions/cardio-vision`, Claude Vision mit erzwungenem JSON-Schema, Einheiten im Feldnamen, `null` statt Raten). Server und Client prüfen die Plausibilität; ungültige Werte werden zu leeren Feldern mit Hinweis „bitte prüfen“. Ans Modell geht nur das Foto, keine Profil- oder Gesundheitswerte; es wird nicht gespeichert. **Noch nicht aktiv:** braucht Supabase (Login, Secret `ANTHROPIC_API_KEY`, Deploy). Bis dahin manuelle Eingabe.
- **Zone 2:** 60–70 % von (220 − Alter), Alter aus dem Profil, Grenzen anpassbar (40–95 %). Eine Einheit zählt als Zone 2 ab 30 Min. mit Ø-Puls innerhalb der Grenzen.
- **Wochenübersicht:** Zone-2-Einheiten (Ziel 3 à 30–45 Min.), Gesamtminuten, Schritte (Ziel 8'000–10'000), Ruhepuls-Schnitt gegenüber der Vorwoche. Cardio-kcal sind nur informativ und verändern das Essensziel nicht.
- **Apple Health / HealthKit ist nicht umgesetzt.** Eine Web-App hat keinen Zugriff auf HealthKit. Eine spätere Erweiterung wäre über einen Capacitor-Wrapper (native iOS-Hülle um diese App) mit einem HealthKit-Plugin möglich, das als weiterer `WearableProvider` dieselben `CardioInput`-Datensätze liefert. Duplikatprüfung und Validierung greifen dann automatisch.

## Konto und Sync (Supabase)

Optional über **Einstellungen → Konto und Sync** (Login per E-Mail-Link). Ohne Login bleibt alles lokal.

- **Server:** Supabase-Projekt „Fitness“. Migration `supabase/migrations/20261128120000_sync_records.sql`: Tabelle `sync_records` (eine Zeile pro lokalem Datensatz: Tabelle, ID, JSON, Löschmarke, `updated_at` als Serverzeit) mit Row-Level-Security – jeder Nutzer liest und schreibt nur `user_id = auth.uid()`. Bilder (Geräte- und Fortschrittsfotos) liegen im privaten Bucket `user-files` unter `{user_id}/{tabelle}/{id}`, Policies auf den eigenen Ordner.
- **Client:** `src/data/sync/engine.ts` (reine Logik, mit Fake-Server getestet), `supabase.ts` (Adapter), `index.ts` (Login, Status, automatischer Sync beim Start, alle 2 Min. und beim Verlassen der App).
- **Änderungserkennung** über Hashes je Zeile (lokale Tabelle `syncState`, nicht im Backup); Löschungen = seit dem letzten Sync verschwundene Zeilen. Konflikte: Die noch nicht hochgeladene lokale Änderung gewinnt; nie synchronisierte Zeilen (z. B. Startdaten eines neuen Geräts) übernimmt der Server.
- Ausschlüsse und Lieblingszutaten haben geräteunabhängige IDs (Migration `stable-food-ids-v1`), damit sie nicht doppelt entstehen.
- Öffentliche Werte (Projekt-URL, Publishable Key) stehen in `.env.production`; das ist kein Geheimnis, der Datenzugriff ist durch RLS geschützt. Einstellung im Supabase-Dashboard: *Authentication → URL Configuration* → Site URL und Redirect-URL der App.

## Architektur

| Schicht | Ort | Inhalt |
|---|---|---|
| Domäne | `src/domain/` | Typen, Validierung (Komma-Dezimal, ganze Wdh.), Volumen, Bestleistungen, Vergleichsreihen, Scheibenrechner, Formatierung TT.MM.JJJJ / 24 h – reine Funktionen, ohne UI und DB |
| Daten | `src/data/` | Dexie-Schema (`db.ts`), Repositories (`repositories/*`), Seed (`seed/`) |
| UI | `src/app/`, `src/components/` | Next.js App Router (nur Client-Komponenten), Tailwind CSS v4, shadcn-artige Komponenten auf Radix (`components/ui`), Recharts |

Seiten: Start (`/`), Trainingsplan (`/plan`), Geräte (`/geraete`), Fortschritt (`/fortschritt`), Verlauf (`/verlauf`), Einstellungen (`/einstellungen`, über das Zahnrad), laufendes Training (`/training`).

Stack: Next.js 16, React 19, TypeScript, Tailwind CSS 4, Radix UI, Dexie 4, Zod 4, Recharts 3, Vitest, Playwright.

## Datenhaltung

Die UI greift ausschliesslich über `repos` (`src/data/index.ts`) auf Daten zu. Für eine spätere Supabase-Synchronisierung kann dort eine zweite Implementierung bzw. ein Sync-Layer andocken; alle Datensätze haben stabile IDs (UUID bzw. feste Seed-IDs) und `createdAt`/`updatedAt`.

**Datenmodell (getrennte Konzepte):**

- `devices` – physisches Gerät inkl. Beladungsart (`selectorized` / `plate_loaded`), Gewichtsabstufung, Scheibengrössen, optional verifiziertes Startgewicht, Bild.
- `deviceImages` – hochgeladene Fotos als `ArrayBuffer` (persistent, im Backup enthalten).
- `exercises` – Übung mit genau einem zugeordneten Gerät. Mehrere Übungen können dasselbe Gerät nutzen (z. B. Butterfly und Reverse Butterfly an einer Kombimaschine).
- `exerciseSettings` – persönliche Einstellungen je **Übung + Gerät** (Sitzhöhe, Startposition, Rückenlehne, Griff, Notiz).
- `templates` / `templateSlots` – Trainingsvorlagen und Übungspositionen mit Zielsätzen, Wiederholungsbereich, optionaler Pause und alternativen Übungen (Beinpresse Block ↔ Scheiben, Latzug Pulldown-Maschine ↔ klassisch am Kabelzug).
- `sessions` – Trainingseinheit (läuft / pausiert / abgeschlossen / abgebrochen).
- `sessionExercises` – tatsächlich durchgeführte Übung mit dem **tatsächlich verwendeten Gerät** und einem **Snapshot** (Namen, Ziele, Einstellungen). Spätere Änderungen an Vorlagen, Übungen oder Geräten verändern die Historie nicht.
- `sets` – Satz mit Gewicht, Wiederholungen, Status, Aufwärm-Kennzeichen, Notiz und der **pro Satz gespeicherten Berechnungsgrundlage** (`weightBasis`: Gewichtsblock, Scheibengewicht gesamt oder Scheibenrechner mit Beladung links/rechts, inkl. ob ein Startgewicht eingerechnet wurde).
- `settings` – Benutzereinstellungen (Scheibengrössen, Pausentimer, Aufwärmsätze im Volumen, Wochenplan, Meal-Prep-Rhythmus, Zone-2-Grenzen).
- `cardioSessions` / `dailyMetrics` – siehe „Cardio und Wearables“.

**Rechenregeln:**

- Volumen = Σ Gewicht × Wiederholungen aller **abgeschlossenen Arbeitssätze**; Aufwärmsätze standardmässig ausgeschlossen.
- Bestleistungen und Diagramme nur aus abgeschlossenen Sätzen **abgeschlossener** Einheiten; abgebrochene Einheiten und offene Sätze fliessen nie ein.
- Vergleiche nur innerhalb derselben Übung + desselben Geräts + derselben Berechnungsgrundlage („Vergleichsreihe“). Beinpresse Block und Beinpresse Scheiben sind getrennte Geräte und Übungen.
- „Letztes Mal“ zeigt die letzte abgeschlossene Durchführung derselben Übung am selben Gerät – unabhängig davon, ob sie in Training A oder B stattfand (relevant für den Bauchcrunch).
- Für die scheibenbeladene Beinpresse wird standardmässig nur das **aufgelegte Scheibengewicht** dokumentiert. Die Kennzahl ist keine effektive Kraft und kein mechanischer Widerstand.

**Backup:** JSON-Export aller Tabellen inklusive eigener Fotos (Base64); Import mit Zod-Schema- und Referenzprüfung, nur nach Bestätigung und atomar (alles oder nichts). Zusätzlich CSV-Export (eine Zeile pro Satz, Semikolon, UTF-8).

## Echte Cybex-Geräte und Bilder ergänzen

Die 16 vorbereiteten Geräte sind **Gerätekategorien**, keine verifizierten Modelle. Sie tragen bewusst keine Modell- oder Seriennummern und zeigen „Konkretes Modell noch nicht hinterlegt“. Die Abbildungen sind eigene, schematische Strichillustrationen (je Gerät unterschiedlich) und als „Illustration – kein Produktfoto“ gekennzeichnet.

1. **Geräte → Gerät antippen.** Unter „Modell“ und „Serie“ die Bezeichnung eintragen, die tatsächlich am Gerät im Studio steht.
2. **Eigenes Foto:** „Eigenes Foto“ wählen (Kamera oder Galerie). Das Bild wird verkleinert, lokal gespeichert und ist im Backup enthalten. Erneutes Hochladen ersetzt es.
3. **Bild-URL:** Nur verwenden, wenn Quelle und Nutzungsrecht geklärt sind. Quelle ist ein Pflichtfeld, das Nutzungsrecht wird mitgespeichert. Externe Bilder werden online geladen und sind nicht im Backup enthalten. Bei Ladefehlern erscheint automatisch die Illustration.
4. **Kombimaschinen:** Adduktoren und Abduktoren sind bereits als zwei Übungen an einer gemeinsamen Maschine angelegt (getrennte Historien und Einstellungen). Gibt es im Studio zwei getrennte Geräte: neues Gerät anlegen und eine der Übungen im Trainingsplan diesem Gerät zuordnen.
   **Butterfly / Reverse Butterfly:** Trainingsplan → Training A → Reverse Butterfly → Bearbeiten → Gerät „Cybex Butterfly / Pec Fly“ wählen. Historien, Einstellungen und Bestleistungen bleiben je Übung getrennt. Das separate Rear-Delt-Gerät kann danach archiviert werden.
5. **Beinbeuger sitzend/liegend:** Die Ausführung beim Gerät unter „Ausführung / Variante“ eintragen. Für eine **zweite** Ausführung mit eigener Historie im Trainingsplan „Neue Übung anlegen“.
6. **Plate-loaded Startgewicht:** Nur einen gesicherten Wert eintragen und bewusst entscheiden, ob er in die Kennzahl einfliesst. Sätze mit und ohne Startgewicht bilden getrennte Vergleichsreihen; alte Sätze werden nicht umgerechnet.
7. **Neue Geräte:** Geräte → „+ Gerät“. Nicht mehr vorhandene Geräte **archivieren** statt löschen – die Historie zeigt sie weiterhin korrekt an.

Bei vorbereiteten Geräten den Code (`src/data/seed/seedData.ts`) nur für neue Installationen ändern; bestehende Installationen werden nicht erneut geseedet. Später ergänzte Inhalte (Schulterpresse, Adduktoren-/Abduktorenmaschine) kommen über einmalige Ergänzungen in `src/data/seed/seed.ts` (`SEED_ADDITIONS`, `applyMigrations`): Sie legen nur Fehlendes an, überschreiben keine eigenen Änderungen und fügen eine bewusst entfernte Übung nicht erneut ein. Nach dem Import eines älteren Backups laufen sie einmal über die importierten Daten.

## Bekannte Einschränkungen

- Nur lokal pro Browser und Gerät; keine Synchronisierung und kein Login. Datenübertragung zwischen Geräten nur per Backup-Datei.
- Keine verifizierten Cybex-Modelle und keine echten Produktfotos.
- Der Service Worker speichert die App-Dateien für Offline-Nutzung. Er ist bewusst minimal (Netzwerk zuerst, Cache als Fallback) und ohne Update-Hinweis.
- Pausentimer: Vibration nur auf Geräten, die die Vibration-API unterstützen (nicht iOS Safari). Läuft der Bildschirm gesperrt, gibt es keine Benachrichtigung.
- Datumseingaben im benutzerdefinierten Zeitraum nutzen den nativen Datumsdialog; dessen Darstellung bestimmt der Browser.
- Das Gesamtvolumen einer Einheit (Verlaufsdetail) summiert über verschiedene Geräte und dient nur als grobe Orientierung; aussagekräftig ist das Volumen pro Übung im Fortschritt.
