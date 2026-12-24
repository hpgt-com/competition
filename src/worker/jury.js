// Juryen: poeng 1–10 på fire kriterier, begrunnelse og inhabilitet per bidrag, og levering som låser poengene.
// Juryen logger inn med lenke på e-post til adressen som er registrert for gruppen (beslutning 0005). Poengene låses
// når gruppen leverer (også i databasen, migrations/0003) og når perioden stenger (webTo), uansett om gruppen har levert.
import { CATEGORY_IDS } from "../settings.js";
import { osloToUtc } from "../time.js";
import { audit } from "./audit.js";

export const periodClosed = (settings, now = Date.now()) => now > osloToUtc(settings.webTo) + 59_999;
export const webVotingOpen = (settings, now = Date.now()) => now >= osloToUtc(`${settings.webFrom}T00:00`) && !periodClosed(settings, now);

export function parseGroup(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    members: JSON.parse(row.members || "[]"),
    share: { foto: row.share_foto, film: row.share_film, reels: row.share_reels },
    deliveredAt: row.delivered_at,
    deliveredBy: row.delivered_by,
  };
}

export async function listGroups(env) {
  const { results } = await env.DB.prepare("SELECT * FROM jury_groups ORDER BY created_at").all();
  return results.map(parseGroup);
}

export async function groupsForEmail(env, email) {
  const { results } = await env.DB.prepare("SELECT * FROM jury_groups WHERE lower(email) = ? ORDER BY created_at").bind(email.toLowerCase()).all();
  return results.map(parseGroup);
}

export async function approvedEntries(env, category) {
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.category, e.title, e.description, e.url, e.file_type, e.user_id, u.name AS user_name
     FROM entries e JOIN users u ON u.id = e.user_id WHERE e.status = 'approved' AND e.category = ? ORDER BY e.created_at`,
  ).bind(category).all();
  return results;
}

export async function groupScores(env, groupId) {
  const { results } = await env.DB.prepare("SELECT * FROM jury_scores WHERE group_id = ?").bind(groupId).all();
  return Object.fromEntries(results.map((r) => [r.entry_id, r]));
}

export const isComplete = (s) => !!s && (s.inhabil === 1 || [s.c1, s.c2, s.c3, s.c4].every((v) => Number.isInteger(v)));

// Bidrag i kategoriene der gruppen teller (andel over 0) som mangler poeng eller inhabilitet
export async function missingForGroup(env, group) {
  const scores = await groupScores(env, group.id);
  let missing = 0;
  for (const cat of CATEGORY_IDS) {
    if (!(group.share[cat] > 0)) continue;
    for (const e of await approvedEntries(env, cat)) if (!isComplete(scores[e.id])) missing++;
  }
  return missing;
}

// Fremdriften per bidrag for administratorene: bare om bidraget er vurdert, mangler eller er meldt inhabil, aldri poeng
// eller begrunnelse. Arrangøren kan delta selv, så juryens vurderinger holdes skjult for admin fram til kåringen.
export const progressStatus = (s) => (s?.inhabil === 1 ? "inhabil" : isComplete(s) ? "done" : "missing");

export async function groupProgress(env, group) {
  const scores = await groupScores(env, group.id);
  const out = [];
  for (const cat of CATEGORY_IDS) {
    if (!(group.share[cat] > 0)) continue;
    const entries = (await approvedEntries(env, cat)).map((e) => ({ id: e.id, title: e.title, status: progressStatus(scores[e.id]) }));
    out.push({ category: cat, entries });
  }
  return out;
}

export const AUDIT_INVITE = "Sendte invitasjon til jurygruppe";
export const AUDIT_REMIND = "Sendte påminnelse til jurygruppe";

// Når gruppen sist lagret en vurdering, sist logget inn (økter som finnes), og når invitasjon og påminnelse sist ble sendt
export async function groupActivity(env, group) {
  const [saved, login, sent] = await Promise.all([
    env.DB.prepare("SELECT MAX(updated_at) AS at FROM jury_scores WHERE group_id = ?").bind(group.id).first(),
    env.DB.prepare("SELECT MAX(s.created_at) AS at FROM sessions s JOIN users u ON u.id = s.user_id WHERE lower(u.email) = ?").bind(group.email.toLowerCase()).first(),
    env.DB.prepare("SELECT action, MAX(at) AS at FROM audit_log WHERE subject = ? AND action IN (?, ?) GROUP BY action").bind(group.id, AUDIT_INVITE, AUDIT_REMIND).all(),
  ]);
  const by = Object.fromEntries((sent.results ?? []).map((r) => [r.action, r.at]));
  return { savedAt: saved?.at ?? null, loginAt: login?.at ?? null, invitedAt: by[AUDIT_INVITE] ?? null, remindedAt: by[AUDIT_REMIND] ?? null };
}

// Teksten i påminnelsen: hvor mange vurderinger som gjenstår, og fristen
export function reminderText({ group, settings, missing, origin }) {
  return [
    `Hei, ${group.name}!`,
    "",
    `Dette er en påminnelse om juryvurderingen i foto- og videokonkurransen til Harstad Hang- og Paragliderklubb ${settings.year}.`,
    `Det gjenstår ${missing} ${missing === 1 ? "vurdering" : "vurderinger"}, og fristen er ${settings.webTo.replace("T", " kl. ")}.`,
    "Når alle bidragene er vurdert, trykker dere «Lever endelig vurdering». Les gjerne gjennom begrunnelsene først, de vises på storskjermen under kåringen.",
    "",
    "Logg inn med e-postadressen til gruppen her:",
    `${origin}/jury`,
  ].join("\n");
}

export const locked = (group, settings, now = Date.now()) => !!group.deliveredAt || periodClosed(settings, now);

const score = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : undefined;
};

// Lagrer poengene for ett bidrag. form: URLSearchParams med c1–c4, reason, inhabil og member.
export async function saveScore(env, group, entry, form, member, settings, now = Date.now()) {
  if (locked(group, settings, now)) return { error: "Poengene er låst" };
  if (!(group.share[entry.category] > 0)) return { error: "Gruppen vurderer ikke denne kategorien" };
  const inhabil = form.get("inhabil") === "1" ? 1 : 0;
  const values = ["c1", "c2", "c3", "c4"].map((k) => score(form.get(k)));
  if (values.some((v) => v === undefined)) return { error: "Poengene må være hele tall fra 1 til 10" };
  const reason = String(form.get("reason") ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 1000);
  await env.DB.prepare(
    `INSERT INTO jury_scores (group_id, entry_id, c1, c2, c3, c4, reason, inhabil, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (group_id, entry_id) DO UPDATE SET c1 = excluded.c1, c2 = excluded.c2, c3 = excluded.c3, c4 = excluded.c4,
       reason = excluded.reason, inhabil = excluded.inhabil, updated_by = excluded.updated_by,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  ).bind(group.id, entry.id, ...(inhabil ? [null, null, null, null] : values), reason, inhabil, member).run();
  // Uten poengene: loggen vises i admin, og en administrator kan delta selv
  await audit(env, `${member} (${group.name})`, inhabil ? "Meldte inhabil" : "Lagret juryvurdering", entry.id, null);
  return { ok: true };
}

export async function deliver(env, group, member, settings, now = Date.now()) {
  if (locked(group, settings, now)) return { error: "Poengene er allerede låst" };
  const missing = await missingForGroup(env, group);
  if (missing > 0) return { error: `${missing} vurderinger mangler` };
  const row = await env.DB.prepare(
    "UPDATE jury_groups SET delivered_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), delivered_by = ? WHERE id = ? AND delivered_at IS NULL RETURNING id",
  ).bind(member, group.id).first();
  if (!row) return { error: "Poengene er allerede levert" };
  await audit(env, `${member} (${group.name})`, "Leverte endelig vurdering", group.id, null);
  return { ok: true };
}

// ---- Administratorenes oppsett av gruppene ----

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function parseGroupForm(form, normalizeEmail) {
  const name = clean(form.get("name"), 80);
  if (!name) return { error: "Skriv navnet på gruppen" };
  const email = normalizeEmail(form.get("email"));
  if (!email) return { error: "Skriv en gyldig e-postadresse for gruppen" };
  const members = clean(form.get("members"), 500).split(",").map((m) => m.trim()).filter(Boolean).slice(0, 20);
  const share = {};
  for (const cat of CATEGORY_IDS) {
    const v = Number(form.get(`share_${cat}`));
    if (!Number.isInteger(v) || v < 0 || v > 100) return { error: "Andelene må være hele tall fra 0 til 100" };
    share[cat] = v;
  }
  return { group: { name, email, members, share } };
}

export async function createGroup(env, admin, g) {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO jury_groups (id, name, email, members, share_foto, share_film, share_reels) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, g.name, g.email, JSON.stringify(g.members), g.share.foto, g.share.film, g.share.reels).run();
  await audit(env, admin.email, "La til jurygruppe", id, g.name);
  return id;
}

// Gruppen kan endres til den har levert. Andelene påvirker poengberegningen, så endringen logges.
export async function updateGroup(env, admin, id, g) {
  const before = await env.DB.prepare("SELECT email FROM jury_groups WHERE id = ?").bind(id).first();
  const row = await env.DB.prepare(
    "UPDATE jury_groups SET name = ?, email = ?, members = ?, share_foto = ?, share_film = ?, share_reels = ? WHERE id = ? AND delivered_at IS NULL RETURNING id",
  ).bind(g.name, g.email, JSON.stringify(g.members), g.share.foto, g.share.film, g.share.reels, id).first();
  if (!row) return { error: "Gruppen finnes ikke eller har levert" };
  await audit(env, admin.email, "Endret jurygruppe", id, `${g.name}: ${g.share.foto}/${g.share.film}/${g.share.reels} %${before.email === g.email ? "" : ". E-postadressen til gruppen ble endret"}`);
  return { ok: true };
}
