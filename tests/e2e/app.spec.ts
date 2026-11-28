import { expect, test, type Page } from "@playwright/test";

// 1×1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function firstSet(page: Page, exercise: string) {
  const card = page.locator("article", { has: page.getByRole("heading", { name: exercise, exact: true }) });
  return { card, weight: card.getByLabel(/Gewicht \(kg\)|Scheibengewicht gesamt \(kg\)/).first(), reps: card.getByLabel("Wdh.").first() };
}

test("Training starten, Satz erfassen, nach Neuladen wiederherstellen und abschliessen", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Training A/ })).toBeVisible();
  await page.getByRole("button", { name: /Training A/ }).click();
  await expect(page).toHaveURL(/\/training\/$/);

  const { card, weight, reps } = await firstSet(page, "Brustpressen");
  await expect(card.getByText("Cybex Brustpresse")).toBeVisible();
  await expect(card.getByRole("img", { name: /Illustration: Cybex Brustpresse/ })).toBeVisible();
  await weight.fill("42,5");
  await reps.fill("10");
  await card.getByRole("button", { name: "Satz 1 abschliessen" }).click();
  await expect(card.getByRole("button", { name: "Satz 1 wieder öffnen" })).toBeVisible();

  // Zweiter Satz: nur Werte, nicht abgeschlossen → nach Reload weiterhin vorhanden
  await card.getByLabel("Wdh.").nth(1).fill("8");
  await page.waitForTimeout(800);
  await page.reload();
  const again = await firstSet(page, "Brustpressen");
  await expect(again.weight).toHaveValue("42.5");
  await expect(again.reps).toHaveValue("10");
  await expect(again.card.getByLabel("Wdh.").nth(1)).toHaveValue("8");
  await expect(again.card.getByRole("button", { name: "Satz 1 wieder öffnen" })).toBeVisible();

  // Startseite zeigt Fortsetzen
  await page.goto("/");
  await page.getByRole("link", { name: /Training fortsetzen/ }).click();
  await page.getByRole("button", { name: /Training abschliessen/ }).click();
  await page.getByRole("button", { name: "Abschliessen", exact: true }).click();
  await expect(page).toHaveURL(/\/verlauf\/detail\/\?id=/);
  await expect(page.getByText("Abgeschlossen").first()).toBeVisible();
  await expect(page.getByText("42.5 kg").first()).toBeVisible();

  // Fortschritt
  await page.goto("/fortschritt/");
  await expect(page.getByText("Höchstes Arbeitsgewicht", { exact: true })).toBeVisible();
  await expect(page.getByText("42.5 kg").first()).toBeVisible();

  // Startseite zeigt Wochenplan-Hinweis und Programmphase
  await page.goto("/");
  await expect(page.getByText(/laut Wochenplan/)).toBeVisible();
  await expect(page.getByText(/Programmwoche 1/)).toBeVisible();
});

test("Gerätebild hochladen und nach Neuladen anzeigen", async ({ page }) => {
  await page.goto("/geraete/bearbeiten/?id=dev-row");
  await expect(page.getByRole("heading", { name: "Cybex Rudermaschine" })).toBeVisible();
  await page.getByTestId("device-image-input").setInputFiles({ name: "ruder.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("img", { name: "Foto: Cybex Rudermaschine" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("img", { name: "Foto: Cybex Rudermaschine" })).toBeVisible();
  await page.goto("/geraete/");
  await expect(page.getByRole("img", { name: "Foto: Cybex Rudermaschine" })).toBeVisible();
});

test("Beinpresse: Variante wechseln und Scheibenrechner nutzen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Training B/ }).click();
  const card = page.locator("article").first();
  await expect(card.getByRole("heading", { name: "Beinpresse – Gewichtsblock" })).toBeVisible();
  await card.getByRole("radio", { name: "Gewichtsscheiben" }).click();
  await expect(card.getByRole("heading", { name: "Beinpresse – Gewichtsscheiben" })).toBeVisible();
  await expect(card.getByLabel("Scheibengewicht gesamt (kg)").first()).toBeVisible();
  await card.getByRole("radio", { name: "Scheibenrechner" }).click();
  await card.getByRole("button", { name: /Scheibenrechner öffnen/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "20 kg hinzufügen (Pro Seite)" }).click();
  await dialog.getByRole("button", { name: "20 kg hinzufügen (Pro Seite)" }).click();
  await expect(dialog.getByText("80 kg").first()).toBeVisible();
  await dialog.getByRole("button", { name: /Übernehmen/ }).click();
  await expect(card.getByRole("button", { name: /Scheibenrechner öffnen, aktuell 80 kg/ })).toBeVisible();

  // Mit erfasstem Satz zurück wechseln → Rückfrage, keine stille Umbuchung
  await card.getByLabel("Wdh.").first().fill("10");
  await card.getByRole("button", { name: "Satz 1 abschliessen" }).click();
  await card.getByRole("radio", { name: "Gewichtsblock" }).click();
  await expect(page.getByRole("dialog", { name: "Bereits erfasste Sätze" })).toBeVisible();
  await page.getByRole("button", { name: /zusätzliche Übung anlegen/ }).click();
  await expect(page.getByRole("heading", { name: "Beinpresse – Gewichtsblock" })).toBeVisible();
  await expect(card.getByRole("heading", { name: "Beinpresse – Gewichtsscheiben" })).toBeVisible();
});

test("Backup exportieren und wieder importieren", async ({ page }) => {
  await page.goto("/geraete/bearbeiten/?id=dev-biceps");
  await page.getByTestId("device-image-input").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("img", { name: "Foto: Cybex Bizepsmaschine" })).toBeVisible();

  await page.goto("/einstellungen/");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Vollständiges Backup/ }).click();
  const download = await downloadPromise;
  const path = await download.path();

  // Daten verändern: Gerät umbenennen
  await page.goto("/geraete/bearbeiten/?id=dev-biceps");
  await page.getByLabel("Gerätename").fill("Umbenannt");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByText("✓ Gespeichert")).toBeVisible();

  await page.goto("/einstellungen/");
  await page.getByTestId("backup-input").setInputFiles(path!);
  await expect(page.getByRole("dialog", { name: "Alle lokalen Daten überschreiben?" })).toBeVisible();
  await page.getByRole("button", { name: "Überschreiben & importieren" }).click();
  await expect(page.getByText("Backup importiert.")).toBeVisible();

  await page.goto("/geraete/bearbeiten/?id=dev-biceps");
  await expect(page.getByLabel("Gerätename")).toHaveValue("Cybex Bizepsmaschine");
  await expect(page.getByRole("img", { name: "Foto: Cybex Bizepsmaschine" })).toBeVisible();

  // Ungültige Datei wird abgelehnt
  await page.goto("/einstellungen/");
  await page.getByTestId("backup-input").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"app":"falsch"}') });
  await expect(page.getByText(/Import abgelehnt/)).toBeVisible();
});

test("Verwechselte Beinpresse-Werte im Verlauf tauschen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Training B/ }).click();
  const stack = page.locator("article").first();
  await stack.getByLabel("Gewicht (kg)").first().fill("80");
  await stack.getByLabel("Wdh.").first().fill("12");
  await stack.getByRole("button", { name: "Satz 1 abschliessen" }).click();
  await stack.getByRole("radio", { name: "Gewichtsscheiben" }).click();
  await page.getByRole("button", { name: /zusätzliche Übung anlegen/ }).click();
  const plates = page.locator("article", { has: page.getByRole("heading", { name: "Beinpresse – Gewichtsscheiben" }) });
  await plates.getByLabel("Scheibengewicht gesamt (kg)").first().fill("120");
  await plates.getByLabel("Wdh.").first().fill("10");
  await plates.getByRole("button", { name: "Satz 1 abschliessen" }).click();
  await page.getByRole("button", { name: /Training abschliessen/ }).click();
  await page.getByRole("button", { name: "Abschliessen", exact: true }).click();
  await expect(page).toHaveURL(/\/verlauf\/detail\//);

  await page.getByRole("button", { name: "Korrigieren" }).click();
  await page.getByRole("button", { name: "Optionen für Beinpresse – Gewichtsblock" }).click();
  await page.getByRole("button", { name: /Sätze mit anderer Übung tauschen/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Beinpresse – Gewichtsscheiben/ }).click();
  await page.getByRole("button", { name: "Sätze tauschen" }).click();
  await page.getByRole("button", { name: "Korrektur beenden" }).click();

  const stackCard = page.locator("div.rounded-2xl", { has: page.getByRole("heading", { name: "Beinpresse – Gewichtsblock" }) });
  await expect(stackCard.getByRole("cell", { name: "120 kg" })).toBeVisible();
  const platesCard = page.locator("div.rounded-2xl", { has: page.getByRole("heading", { name: "Beinpresse – Gewichtsscheiben" }) });
  await expect(platesCard.getByRole("cell", { name: /^80 kg/ })).toBeVisible();
  await expect(page.getByText(/Nachträglich korrigiert/)).toBeVisible();
});

test("Latzug: zwischen Pulldown-Maschine und klassischem Kabelzug wählen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Training A/ }).click();
  const card = page.locator("article", { has: page.getByRole("heading", { name: "Latzug – Pulldown-Maschine" }) });
  await expect(card.getByText("Cybex Latzug – Pulldown-Maschine")).toBeVisible();
  await card.getByRole("radio", { name: "klassisch (Kabelzug)" }).click();
  const cable = page.locator("article", { has: page.getByRole("heading", { name: "Latzug – klassisch (Kabelzug)" }) });
  await expect(cable.getByText("Cybex Latzug – Kabelzug (klassisch)")).toBeVisible();
  await expect(cable.getByRole("radio", { name: "klassisch (Kabelzug)" })).toHaveAttribute("aria-checked", "true");
});

test("RIR erfassen und Ausführungshinweise sehen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Training A/ }).click();
  const card = page.locator("article", { has: page.getByRole("heading", { name: "Brustpressen" }) });
  await card.getByText("Ausführung").click();
  await expect(card.getByText(/Schulterblätter zusammen/)).toBeVisible();
  await card.getByLabel("RIR").first().fill("2");
  await card.getByLabel("Gewicht (kg)").first().fill("50");
  await card.getByLabel("Wdh.").first().fill("10");
  await card.getByRole("button", { name: "Satz 1 abschliessen" }).click();
  await page.reload();
  const again = page.locator("article", { has: page.getByRole("heading", { name: "Brustpressen" }) });
  await expect(again.getByLabel("RIR").first()).toHaveValue("2");
});

test("Übungsbibliothek und Programmeinstellungen", async ({ page }) => {
  await page.goto("/plan/uebungen/");
  await expect(page.getByRole("heading", { name: "Übungsbibliothek" })).toBeVisible();
  await expect(page.getByText(/Tempo: 2 Sek. hoch/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Seitheben" })).toBeVisible();
  await page.goto("/einstellungen/");
  await expect(page.getByLabel("Montag")).toHaveValue("A");
  await page.getByLabel("Mittwoch").selectOption("frei");
  await page.reload();
  await expect(page.getByLabel("Mittwoch")).toHaveValue("frei");
});

test("Ernährung: Profil erfassen und Zielwerte sehen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Ernährung" }).click();
  await expect(page.getByRole("heading", { name: "Ernährung einrichten" })).toBeVisible();
  await page.getByLabel("Geburtsjahr").fill("1996");
  await page.getByLabel("Grösse (cm)").fill("180");
  await page.getByLabel("Gewicht (kg)", { exact: true }).fill("100");
  await page.getByLabel("Zielgewicht (kg)").fill("85");
  await page.getByRole("button", { name: /Profil speichern/ }).click();
  await expect(page.getByRole("heading", { name: "Ernährung", exact: true })).toBeVisible();
  await expect(page.getByText(/kcal/).first()).toBeVisible();
  await expect(page.getByText("Mittag · 12:00")).toBeVisible();
  await page.getByRole("radio", { name: "Ziele" }).click();
  await expect(page.getByText("Tagesziel")).toBeVisible();
  await expect(page.getByText(/ärztlicher Check/).first()).toBeVisible();
  await page.getByRole("link", { name: "Mehr" }).click();
  await expect(page.getByRole("link", { name: /Verlauf/ })).toBeVisible();
});

test("Ernährung: Gericht erzeugen, behalten, tauschen; Ausschluss greift", async ({ page }) => {
  await page.goto("/ernaehrung/");
  await page.getByRole("button", { name: /Profil speichern/ }).click(); // Startwerte übernehmen
  const lunch = page.getByRole("region", { name: "Mittag" });
  await lunch.getByRole("button", { name: "Gericht vorschlagen" }).click();
  await expect(lunch.getByRole("heading", { level: 3 })).toBeVisible();
  await expect(lunch.getByText("Zutaten (Rohgewicht)")).toBeVisible();
  await lunch.getByRole("button", { name: "Behalten" }).click();
  await expect(lunch.getByRole("button", { name: "Tauschen" })).toBeDisabled();
  await lunch.getByRole("button", { name: "Entsperren" }).click();
  const before = await lunch.getByRole("heading", { level: 3 }).textContent();
  await lunch.getByRole("button", { name: "Tauschen" }).click();
  await expect(lunch.getByRole("heading", { level: 3 })).not.toHaveText(before ?? "");

  const dinner = page.getByRole("region", { name: "Abend" });
  await dinner.getByRole("button", { name: "Abend-Standardvorlage" }).click();
  await expect(dinner.getByText("Hüttenkäse", { exact: true })).toBeVisible();

  await page.getByRole("radio", { name: "Ausschlüsse" }).click();
  await page.getByLabel("Zutat ausschliessen").fill("Reis");
  await page.getByRole("button", { name: "Ausschluss hinzufügen" }).click();
  await page.getByRole("radio", { name: "Zutaten" }).click();
  await expect(page.getByText("Pouletbrust")).toBeVisible();
  await expect(page.getByText(/^Reis$/)).toHaveCount(0);

  await page.getByRole("radio", { name: "Gerichte" }).click();
  for (let i = 0; i < 3; i++) {
    await lunch.getByRole("button", { name: "Tauschen" }).click();
    await expect(lunch.locator("li", { hasText: /^Reis/ })).toHaveCount(0);
  }
});

test("Meal-Prep: Woche planen, kochen, Einkaufsliste, Freestyle", async ({ page }) => {
  await page.goto("/ernaehrung/");
  await page.getByRole("button", { name: /Profil speichern/ }).click();
  await page.getByRole("link", { name: "Mehr" }).click();
  await page.getByRole("link", { name: /Meal-Prep/ }).click();
  await page.getByRole("button", { name: "Woche planen" }).click();
  await expect(page.getByText(/Mittag: /).first()).toBeVisible();
  await expect(page.getByText(/· Freestyle/)).toHaveCount(2);
  await expect(page.getByText("✓ im Ziel").or(page.getByText(/> 5 % Abweichung/)).first()).toBeVisible();

  // Freestyle-Schnell-Log
  await page.getByRole("radio", { name: "schwer" }).first().click();
  await expect(page.getByText(/Gerechnet mit ca\./).first()).toBeVisible();

  // Kochsession
  await page.getByRole("link", { name: "Kochen" }).first().click();
  await expect(page.getByRole("heading", { name: /Kochen: Sonntag/ })).toBeVisible();
  await expect(page.getByText(/Behälter 1: Montag-Mittag/)).toBeVisible();
  await expect(page.getByText(/am Verzehrtag frisch dazu: .*Gurke/)).toBeVisible();
  await page.getByRole("button", { name: "Schritt 1 erledigt" }).click();
  await expect(page.getByRole("button", { name: "Schritt 1 wieder öffnen" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Schritt 1 wieder öffnen" })).toBeVisible();

  // Einkaufsliste
  await page.goto("/mealprep/");
  await page.getByRole("link", { name: "Einkaufsliste" }).click();
  await expect(page.getByRole("heading", { name: "Einkaufsliste" })).toBeVisible();
  await expect(page.getByText("Fleisch & Fisch")).toBeVisible();
  const first = page.getByRole("checkbox").first();
  await first.click();
  await expect(first).toBeChecked();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Als Text" }).click();
  expect((await download).suggestedFilename()).toMatch(/^einkaufsliste-\d{4}-\d{2}-\d{2}\.txt$/);
});

test("Körper: Gewicht, Umfänge, Foto und Dashboard", async ({ page }) => {
  await page.goto("/fortschritt/");
  await page.getByRole("radio", { name: "Körper" }).click();
  await page.getByLabel("Morgengewicht (kg)").fill("158,4");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByText("158.4 kg").first()).toBeVisible();
  await expect(page.getByText(/Kein Vorschlag/)).toBeVisible();

  await page.getByLabel("Taille (cm)").fill("140");
  await page.getByRole("button", { name: /Umfänge für heute speichern/ }).click();
  await expect(page.getByRole("cell", { name: "140" })).toBeVisible();

  await page.getByTestId("progress-photo-input").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("img", { name: /Fortschrittsfoto/ })).toBeVisible();

  await page.goto("/");
  await expect(page.getByText(/158.4 kg ✓/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trend" })).toBeVisible();
});

test("Cardio: manuell erfassen, Garmin-CSV importieren mit Duplikat, Zone 2", async ({ page }) => {
  // Profil für Zone 2 (Alter aus Geburtsjahr)
  await page.goto("/ernaehrung/");
  await page.getByLabel("Geburtsjahr").fill("1992");
  await page.getByRole("button", { name: /Profil speichern/ }).click();
  await expect(page.getByRole("heading", { name: "Ernährung", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Mehr" }).click();
  await page.getByRole("link", { name: /Cardio/ }).click();
  await expect(page.getByRole("heading", { name: "Cardio" })).toBeVisible();
  await expect(page.getByText(/Foto vom Display/)).toBeVisible();
  await expect(page.getByText(/Garmin-Verbindung ist nicht aktiviert/)).toBeVisible();

  await page.getByLabel("Datum", { exact: true }).first().fill("2026-11-24");
  await page.getByLabel("Startzeit").fill("07:00");
  await page.getByLabel("Dauer (Min.)").fill("40");
  await page.getByLabel("Ø Puls").fill("120");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByText("Gespeichert.").first()).toBeVisible();

  await page.getByLabel("Ø Puls").fill("400");
  await page.getByLabel("Dauer (Min.)").fill("30");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByText("Durchschnittspuls: höchstens 220")).toBeVisible();

  const start = new Date(2026, 10, 24, 7, 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())} 07:01:00`;
  const csv = `Activity Type,Date,Title,Distance,Calories,Time,Avg HR,Max HR\n"Treadmill Running","${stamp}","Lauf","5.00","400","00:41:00","121","140"\n"Walking","2026-11-25 12:00:00","Gehen","3.0","200","00:35:00","105","118"\n`;
  await page.getByLabel("Aktivitätsdatei wählen").setInputFiles({ name: "Activities.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText(/Duplikat – wird mit der vorhandenen Einheit zusammengeführt/)).toBeVisible();
  await expect(page.getByText("Neu", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByText("1 neu übernommen, 1 zusammengeführt.")).toBeVisible();

  await page.getByRole("radio", { name: "Verlauf" }).click();
  await expect(page.getByText(/Quelle: Manuell · Activities.csv#2/)).toBeVisible();
  await expect(page.getByText("Zone 2", { exact: true }).first()).toBeVisible();

  await page.getByRole("radio", { name: "Zone 2" }).click();
  await expect(page.getByText(/Aktuell: \d+–\d+ Schläge/)).toBeVisible();
});

test("Konto und Sync: Login-Formular, ohne Login bleibt alles lokal", async ({ page }) => {
  await page.goto("/einstellungen/");
  await expect(page.getByRole("heading", { name: /Konto und Sync/ })).toBeVisible();
  await expect(page.getByLabel("Passwort")).toBeVisible();
  await page.getByRole("button", { name: /Mit Code aus der Mail anmelden/ }).click();
  await page.getByLabel("E-Mail").fill("a@b");
  await page.getByRole("button", { name: "Login-Code senden" }).click();
  await expect(page.getByText("Bitte eine gültige E-Mail-Adresse eingeben.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Mit Login synchronisieren" })).toBeVisible();
});
