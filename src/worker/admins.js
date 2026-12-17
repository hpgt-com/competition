// Hvem som er administrator (beslutning 0008). Access krever engangskode på e-post foran admin, slik at bare den som
// eier e-postadressen kommer gjennom. Workeren slipper deretter bare inn eierne og administratorene eierne har lagt til.
//
// Eierne: hemmeligheten ADMIN_OWNERS på Workeren, kommaseparert. De kan ikke fjernes i admin, så ingen kan låse alle
// ute. Mangler den, er admin stengt (503), slik at en åpen Access-policy aldri slipper inn alle.
// Administratorene: tabellen admins. Bare eierne kan legge til og fjerne dem, og alt logges.
// Hver administrator har tilgang til delene av admin som eierne har krysset av for (AREAS). Workeren sjekker delen for
// hver forespørsel ut fra adressen (areaFor), så en side uten tilgang svarer 403 selv om noen skriver adressen selv.
import { normalizeEmail } from "./auth.js";
import { audit } from "./audit.js";

export { AREAS, ALL_AREAS, PRESETS, parseAreas, presetName, areaFor, allowed, AREA_HOME } from "../access.js";
import { AREAS, ALL_AREAS, parseAreas, presetName } from "../access.js";

export const parseOwners = (value) => [...new Set(String(value ?? "").split(/[,\s]+/).map((e) => normalizeEmail(e)).filter(Boolean))];

// { role: «owner», «admin» eller null, areas }. Gir { error: 503 } når eierne ikke er satt opp.
export async function adminRole(env, email) {
  const owners = parseOwners(env.ADMIN_OWNERS);
  if (!owners.length) return { error: 503 };
  const e = normalizeEmail(email);
  if (!e) return { role: null };
  if (owners.includes(e)) return { role: "owner", areas: ALL_AREAS };
  const row = await env.DB.prepare("SELECT email, areas FROM admins WHERE email = ?").bind(e).first();
  return row ? { role: "admin", areas: parseAreas(row.areas) } : { role: null };
}

export async function listAdmins(env) {
  const owners = parseOwners(env.ADMIN_OWNERS);
  const { results } = await env.DB.prepare("SELECT email, added_at, added_by, areas FROM admins ORDER BY email").all();
  return { owners, admins: results.filter((r) => !owners.includes(r.email)).map((r) => ({ ...r, areas: parseAreas(r.areas) })) };
}

// Registrerte brukere (deltakere og jury) som ikke allerede er administratorer, til valglisten
export async function adminCandidates(env) {
  const owners = parseOwners(env.ADMIN_OWNERS);
  const { results } = await env.DB.prepare(
    "SELECT email, name FROM users WHERE lower(email) NOT IN (SELECT email FROM admins) ORDER BY name, email LIMIT 500",
  ).all();
  return results.filter((u) => !owners.includes(u.email.toLowerCase()));
}

const areaNames = (areas) => areas.map((a) => AREAS.find(([k]) => k === a)[1]).join(", ") || "ingen deler";

export async function addAdmin(env, owner, value, areas = ALL_AREAS) {
  const email = normalizeEmail(value);
  if (!email) return { error: "Skriv en gyldig e-postadresse" };
  if (parseOwners(env.ADMIN_OWNERS).includes(email)) return { error: "Adressen er allerede eier" };
  const list = parseAreas(areas);
  if (!list.length) return { error: "Velg minst én del av admin" };
  const row = await env.DB.prepare("INSERT INTO admins (email, added_by, areas) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING email")
    .bind(email, owner.email, list.join(",")).first();
  if (!row) return { error: "Adressen er allerede administrator" };
  await audit(env, owner.email, "La til administrator", email, `${email}: ${presetName(list)} (${areaNames(list)})`);
  return { ok: true };
}

export async function setAdminAreas(env, owner, value, areas) {
  const email = normalizeEmail(value);
  if (!email) return { error: "Ukjent adresse" };
  const list = parseAreas(areas);
  if (!list.length) return { error: "Velg minst én del av admin, eller fjern personen" };
  const row = await env.DB.prepare("UPDATE admins SET areas = ? WHERE email = ? RETURNING email").bind(list.join(","), email).first();
  if (!row) return { error: "Adressen er ikke administrator" };
  await audit(env, owner.email, "Endret tilgang", email, `${email}: ${presetName(list)} (${areaNames(list)})`);
  return { ok: true };
}

export async function removeAdmin(env, owner, value) {
  const email = normalizeEmail(value);
  if (!email) return { error: "Ukjent adresse" };
  const row = await env.DB.prepare("DELETE FROM admins WHERE email = ? RETURNING email").bind(email).first();
  if (!row) return { error: "Adressen er ikke administrator" };
  await audit(env, owner.email, "Fjernet administrator", email, email);
  return { ok: true };
}
