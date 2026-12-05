// Leser innstillingene for året fra D1 (tabellen settings, nøkkelen SETTINGS_KEY) over standardverdiene, og
// jurygruppene. Feiler databasen, brukes standardverdiene, så reglene og personvernerklæringen alltid kan vises.
import { mergeSettings, validateSettings, SETTINGS_KEY } from "../settings.js";
import { audit } from "./audit.js";
import { TEST_PHASES } from "../time.js";

// Testfasen gjelder bare i testmiljøet (og i ende-til-ende-testene). I drift leses den ikke.
export const TEST_PHASE_KEY = "test_phase";
export const testPhaseAllowed = (env) => env.ENVIRONMENT === "staging" || env.E2E_TEST_MODE === "1";

export async function loadSettings(env) {
  let stored = null;
  let groups = [];
  let testPhase = "";
  try {
    const { results: rows } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN (?, ?)").bind(SETTINGS_KEY, TEST_PHASE_KEY).all();
    for (const r of rows) {
      if (r.key === SETTINGS_KEY) stored = JSON.parse(r.value);
      else if (testPhaseAllowed(env) && TEST_PHASES.some(([id]) => id && id === JSON.parse(r.value))) testPhase = JSON.parse(r.value);
    }
    const { results } = await env.DB.prepare("SELECT name, share_foto, share_film, share_reels FROM jury_groups ORDER BY created_at").all();
    groups = results.map((g) => ({ name: g.name, share: { foto: g.share_foto, film: g.share_film, reels: g.share_reels } }));
  } catch {
    stored = null;
  }
  const settings = mergeSettings(stored);
  // Ikke-tellbar, så den aldri lagres sammen med innstillingene (settingsFromForm sprer settings)
  Object.defineProperty(settings, "testPhase", { value: testPhase, enumerable: false });
  return { settings, groups, testPhase };
}

// Testfasen i testmiljøet: «» (ekte dato), «innsending», «jury» eller «kaaring» (src/time.js)
export async function saveTestPhase(env, admin, phase) {
  if (!testPhaseAllowed(env)) return { error: "Bare i testmiljøet" };
  if (!TEST_PHASES.some(([id]) => id === phase)) return { error: "Ukjent fase" };
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  ).bind(TEST_PHASE_KEY, JSON.stringify(phase), admin.email).run();
  await audit(env, admin.email, `Testfase: ${TEST_PHASES.find(([id]) => id === phase)[1]}`, TEST_PHASE_KEY, null);
  return { ok: true };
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
