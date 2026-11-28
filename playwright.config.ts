import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// In der Cloud-Umgebung ist Chromium unter /opt/pw-browsers vorinstalliert (evtl. andere Version als @playwright/test erwartet).
const preinstalledChromium = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    ...devices["Pixel 7"],
    browserName: "chromium",
    locale: "de-CH",
    timezoneId: "Europe/Zurich",
    serviceWorkers: "block",
    launchOptions: existsSync(preinstalledChromium) ? { executablePath: preinstalledChromium } : {},
  },
  webServer: {
    command: "npx serve out -l 4173 --no-clipboard",
    url: "http://localhost:4173",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
