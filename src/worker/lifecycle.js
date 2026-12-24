// Året: sikkerhetskopi, gjenoppretting, sletting av personopplysninger og nullstilling til neste år.
//
//  - Sikkerhetskopien er alle tabellene som JSON (konkurranse-ÅR-dato.json), uten innlogginger og økter. Filene i R2
//    er ikke med. Den inneholder personopplysninger og lastes bare ned av administratorene.
//  - Gjenoppretting går bare inn i en tom database, så den aldri kan endre poeng eller stemmer som er låst.
//  - Personopplysningene slettes når fristen i innstillingene (deleteAfterDays etter kåringen) er passert: av den
//    daglige kjøringen (scheduled) eller av en administrator. E-postadresser, medlemslisten, innlogginger, stemmelogg og originalfiler slettes.
//    Navn, titler og resultatene blir stående, fordi de er publisert.
//  - Nullstilling til neste år krever at personopplysningene er slettet.
import { addDays, mergeSettings, SETTINGS_KEY } from "../settings.js";
import { osloEndOfDay } from "../time.js";
import { audit } from "./audit.js";
import { withdrawStaleUploads } from "./entries.js";

export const BACKUP_TABLES = ["settings", "users", "entries", "jury_groups", "jury_scores", "web_votes", "hall_tallies", "audit_log", "members"];
const WIPED_KEY = "wiped_at";

export async function backup(env) {
  const out = { format: "hpgt-competition-backup", version: 1, created: new Date().toISOString(), tables: {} };
  for (const t of BACKUP_TABLES) out.tables[t] = (await env.DB.prepare(`SELECT * FROM ${t}`).all()).results;
  return out;
}

// Om det finnes jurypoeng eller nettstemmer, som må holdes hemmelige til vurderingen er stengt
export async function judgingStarted(env) {
  return (await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM jury_scores) OR EXISTS (SELECT 1 FROM web_votes) AS n").first("n")) === 1;
}

export async function isEmpty(env) {
  for (const t of ["users", "entries", "jury_groups"]) {
    if ((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first("n")) > 0) return false;
  }
  return true;
}

// Kolonnene i hver tabell, så gjenopprettingen bare skriver kjente kolonner
async function columns(env, table) {
  const { results } = await env.DB.prepare(`SELECT name FROM pragma_table_info(?)`).bind(table).all();
  return results.map((r) => r.name);
}

export async function restore(env, admin, data) {
  if (data?.format !== "hpgt-competition-backup" || data.version !== 1 || typeof data.tables !== "object") return { error: "Filen er ikke en sikkerhetskopi fra appen" };
  if (!(await isEmpty(env))) return { error: "Gjenoppretting går bare inn i en tom database. Bruk D1 Time Travel for å gå tilbake i tid (docs/operations.md)." };
  const stmts = [];
  const delivered = [];
  // Tabellene i rekkefølgen fremmednøklene krever. Gruppene legges inn uten levering, så triggerne slipper poengene
  // gjennom, og leveringen settes til slutt.
  for (const t of BACKUP_TABLES) {
    const rows = data.tables[t];
    if (!Array.isArray(rows)) continue;
    const cols = await columns(env, t);
    for (const original of rows) {
      const row = { ...original };
      if (t === "jury_groups" && row.delivered_at) {
        delivered.push(env.DB.prepare("UPDATE jury_groups SET delivered_at = ?, delivered_by = ? WHERE id = ?").bind(row.delivered_at, row.delivered_by, row.id));
        row.delivered_at = null;
        row.delivered_by = null;
      }
      const keys = Object.keys(row).filter((k) => cols.includes(k));
      if (!keys.length) continue;
      stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO ${t} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).bind(...keys.map((k) => row[k])));
    }
  }
  stmts.push(...delivered);
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
  await audit(env, admin.email, "Gjenopprettet fra sikkerhetskopi", null, `${stmts.length} rader fra ${String(data.created).slice(0, 19)}`);
  return { ok: true, rows: stmts.length };
}

export async function wipedAt(env) {
  return env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(WIPED_KEY).first("value");
}

export function deletionDue(settings, now = Date.now()) {
  return now > osloEndOfDay(addDays(settings.eventDate, settings.deleteAfterDays));
}

export async function wipePersonalData(env, actor) {
  const db = env.DB;
  // Originalfilene i R2
  let deleted = 0;
  let cursor;
  do {
    const list = await env.MEDIA.list({ cursor, limit: 1000 });
    if (list.objects.length) {
      await env.MEDIA.delete(list.objects.map((o) => o.key));
      deleted += list.objects.length;
    }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  // Loggføres før e-postene byttes ut, så heller ikke denne raden har en e-postadresse etterpå
  await audit(env, actor, "Slettet personopplysninger", null, `${deleted} filer i R2`);
  await db.batch([
    db.prepare("DELETE FROM login_tokens"),
    db.prepare("DELETE FROM oauth_states"),
    db.prepare("DELETE FROM sessions"),
    db.prepare("DELETE FROM web_votes"),
    db.prepare("DELETE FROM members"),
    db.prepare("DELETE FROM entry_parts"),
    db.prepare("UPDATE users SET email = 'slettet-' || id || '@invalid'"),
    db.prepare("UPDATE jury_groups SET email = ''"),
    db.prepare("UPDATE entries SET description = '', upload_id = NULL"),
    db.prepare("UPDATE audit_log SET actor = '(slettet)', subject = '(slettet)', details = '(slettet)' WHERE action IN ('La til administrator', 'Endret tilgang', 'Fjernet administrator')"),
    db.prepare("UPDATE audit_log SET actor = '(slettet)' WHERE actor LIKE '%@%'"),
    db.prepare("UPDATE entries SET decided_by = '(slettet)' WHERE decided_by LIKE '%@%'"),
    db.prepare("UPDATE settings SET updated_by = '(slettet)' WHERE updated_by LIKE '%@%'"),
    db.prepare(`INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`)
      .bind(WIPED_KEY, JSON.stringify(new Date().toISOString()), "system"),
  ]);
  return { ok: true, files: deleted };
}

// Den daglige kjøringen: sletter når fristen er passert, én gang
export async function scheduledDeletion(env, now = Date.now()) {
  const value = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(SETTINGS_KEY).first("value");
  const settings = mergeSettings(value ? JSON.parse(value) : null);
  if (!deletionDue(settings, now) || (await wipedAt(env))) return { skipped: true };
  return wipePersonalData(env, "system");
}

// Slettingen er for sen når den skulle vært gjort for over to døgn siden. /api/health sier fra, så overvåkingen ser det.
export async function deletionLate(env, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN (?, ?)").bind(SETTINGS_KEY, WIPED_KEY).all();
  const byKey = Object.fromEntries(results.map((r) => [r.key, r.value]));
  if (byKey[WIPED_KEY]) return false;
  return deletionDue(mergeSettings(byKey[SETTINGS_KEY] ? JSON.parse(byKey[SETTINGS_KEY]) : null), now - 2 * 24 * 3600_000);
}

// Rydder hver natt: utløpte innlogginger, økter og OAuth-forsøk, og opplastinger som ble avbrutt
export async function nightlyCleanup(env, now = Date.now()) {
  const at = new Date(now).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_tokens WHERE expires_at < ?").bind(new Date(now - 24 * 3600_000).toISOString()),
    env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(at),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(at),
  ]);
  return { uploads: await withdrawStaleUploads(env, now) };
}

const shiftYear = (v) => v.replace(/^(\d{4})/, (y) => String(Number(y) + 1));

export async function resetForNextYear(env, admin, settings, room) {
  if (!(await wipedAt(env))) return { error: "Slett personopplysningene først" };
  const next = {
    ...settings,
    year: settings.year + 1,
    periodFrom: shiftYear(settings.periodFrom),
    periodTo: shiftYear(settings.periodTo),
    deadline: shiftYear(settings.deadline),
    webFrom: shiftYear(settings.webFrom),
    webTo: shiftYear(settings.webTo),
    eventDate: shiftYear(settings.eventDate),
    prizes: { foto: ["", "", ""], film: ["", "", ""], reels: ["", "", ""] },
  };
  const db = env.DB;
  // Gruppene slettes før poengene: triggerne låser poengene til grupper som har levert, men slipper dem gjennom når
  // gruppen er borte. Fremmednøklene sjekkes først når batchen er ferdig.
  await db.batch([
    db.prepare("PRAGMA defer_foreign_keys = ON"),
    db.prepare("DELETE FROM hall_tallies"),
    db.prepare("DELETE FROM web_votes"),
    db.prepare("DELETE FROM jury_groups"),
    db.prepare("DELETE FROM jury_scores"),
    db.prepare("DELETE FROM entry_parts"),
    db.prepare("DELETE FROM entries"),
    db.prepare("DELETE FROM sessions"),
    db.prepare("DELETE FROM login_tokens"),
    db.prepare("DELETE FROM oauth_states"),
    db.prepare("DELETE FROM users"),
    db.prepare("DELETE FROM settings WHERE key = ?").bind(WIPED_KEY),
    db.prepare(`INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`)
      .bind(SETTINGS_KEY, JSON.stringify(next), admin.email),
  ]);
  await room.reset();
  await audit(env, admin.email, `Nullstilte til ${next.year}`, null, null);
  return { ok: true, year: next.year };
}
