// Medlemslisten fra KlubbAdmin (beslutning 0009). Arrangøren laster opp en eksport (Excel eller CSV) under Admin →
// Medlemsliste. Nettleseren leser filen (public/assets/js/members.js) og sender bare e-postadressene og
// innmeldingsdatoene hit. Bidrag fra en adresse i listen godkjennes automatisk når opplastingen er ferdig, hvis
// medlemmet var meldt inn lenge nok før fristen (minMemberMonths). Ellers venter bidraget på godkjenning som før.
import { audit } from "./audit.js";
import { memberState } from "../members.js";
export { joinedBy, memberState } from "../members.js";

const EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[^\s@<>]{2,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_MEMBERS = 5000;

export async function memberCount(env) {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM members").first("n")) ?? 0;
}

export async function memberInfo(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n, MIN(created_at) AS at FROM members").first();
  return { count: row?.n ?? 0, uploadedAt: row?.at ?? null };
}

export async function lookupMembers(env, emails) {
  const list = [...new Set(emails.map((e) => String(e).toLowerCase()))];
  const out = new Map();
  for (let i = 0; i < list.length; i += 90) {
    const chunk = list.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT email, joined FROM members WHERE email IN (${chunk.map(() => "?").join(",")})`).bind(...chunk).all();
    for (const r of results) out.set(r.email, r);
  }
  return out;
}

// Kontroll av listen fra nettleseren: [{ email, joined }]. Gir { members } eller { error }.
export function cleanMembers(list) {
  if (!Array.isArray(list) || !list.length) return { error: "Fant ingen e-postadresser i filen" };
  if (list.length > MAX_MEMBERS) return { error: `Listen kan ha maks ${MAX_MEMBERS} medlemmer` };
  const seen = new Map();
  for (const m of list) {
    const email = String(m?.email ?? "").trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 254) continue;
    const joined = DATE.test(String(m?.joined ?? "")) ? m.joined : "";
    // Samme adresse flere ganger (familiemedlemskap): den tidligste innmeldingen gjelder
    const prev = seen.get(email);
    if (!prev || (joined && (!prev.joined || joined < prev.joined))) seen.set(email, { email, joined });
  }
  if (!seen.size) return { error: "Fant ingen gyldige e-postadresser i filen" };
  return { members: [...seen.values()] };
}

export async function replaceMembers(env, admin, members) {
  const stmts = [env.DB.prepare("DELETE FROM members")];
  for (const m of members) stmts.push(env.DB.prepare("INSERT INTO members (email, joined) VALUES (?, ?)").bind(m.email, m.joined));
  for (let i = 0; i < stmts.length; i += 500) await env.DB.batch(stmts.slice(i, i + 500));
  await audit(env, admin.email, "Lastet opp medlemslisten", null, `${members.length} medlemmer`);
}

export async function deleteMembers(env, admin) {
  await env.DB.prepare("DELETE FROM members").run();
  await audit(env, admin.email, "Slettet medlemslisten", null, null);
}

// Bidrag som venter, fra medlemmer som er i listen: id-ene som kan godkjennes automatisk
export async function autoApprovable(env, settings, entryIds = null) {
  if (!(await memberCount(env))) return [];
  const { results } = await env.DB.prepare(
    `SELECT e.id, lower(u.email) AS email FROM entries e JOIN users u ON u.id = e.user_id WHERE e.status = 'pending'`,
  ).all();
  const pending = entryIds ? results.filter((r) => entryIds.includes(r.id)) : results;
  const rows = await lookupMembers(env, pending.map((r) => r.email));
  return pending.filter((r) => memberState(1, rows.get(r.email), settings).state === "match").map((r) => r.id);
}
