// Leser innstillingene for året fra D1 (tabellen settings, nøkkelen SETTINGS_KEY) over standardverdiene, og
// jurygruppene. Feiler databasen, brukes standardverdiene, så reglene og personvernerklæringen alltid kan vises.
import { mergeSettings, validateSettings, SETTINGS_KEY } from "../settings.js";
import { audit } from "./audit.js";

export async function loadSettings(env) {
  let stored = null;
  let groups = [];
  try {
    const value = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(SETTINGS_KEY).first("value");
    if (value) stored = JSON.parse(value);
    const { results } = await env.DB.prepare("SELECT name, share_foto, share_film, share_reels FROM jury_groups ORDER BY created_at").all();
    groups = results.map((g) => ({ name: g.name, share: { foto: g.share_foto, film: g.share_film, reels: g.share_reels } }));
  } catch {
    stored = null;
  }
  return { settings: mergeSettings(stored), groups };
}

// Lagrer innstillingene etter kontroll. Gir { errors } eller { ok }.
export async function saveSettings(env, admin, settings) {
  const errors = validateSettings(settings);
  if (errors.length) return { errors };
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  ).bind(SETTINGS_KEY, JSON.stringify(settings), admin.email).run();
  await audit(env, admin.email, "Endret innstillingene", SETTINGS_KEY, JSON.stringify(settings));
  return { ok: true };
}
