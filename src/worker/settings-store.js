// Leser innstillingene for året fra D1 (tabellen settings, nøkkelen SETTINGS_KEY) over standardverdiene. Feiler
// databasen, brukes standardverdiene, så reglene og personvernerklæringen alltid kan vises.
import { mergeSettings, SETTINGS_KEY } from "../settings.js";

export async function loadSettings(env) {
  let stored = null;
  try {
    const value = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(SETTINGS_KEY).first("value");
    if (value) stored = JSON.parse(value);
  } catch {
    stored = null;
  }
  // Jurygruppene kommer i fase 4 (egen tabell). Til da er listen tom, og reglene sier at juryen ikke er satt opp.
  return { settings: mergeSettings(stored), groups: [] };
}
