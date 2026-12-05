// Hvem som er administrator (beslutning 0008). Access krever engangskode på e-post foran admin, slik at bare den som
// eier e-postadressen kommer gjennom. Workeren slipper deretter bare inn eierne og administratorene eierne har lagt til.
//
// Eierne: hemmeligheten ADMIN_OWNERS på Workeren, kommaseparert. De kan ikke fjernes i admin, så ingen kan låse alle
// ute. Mangler den, er admin stengt (503), slik at en åpen Access-policy aldri slipper inn alle.
// Administratorene: tabellen admins. Bare eierne kan legge til og fjerne dem, og alt logges.
import { normalizeEmail } from "./auth.js";
import { audit } from "./audit.js";

export const parseOwners = (value) => [...new Set(String(value ?? "").split(/[,\s]+/).map((e) => normalizeEmail(e)).filter(Boolean))];

// «owner», «admin» eller null. Gir { error: 503 } når eierne ikke er satt opp.
export async function adminRole(env, email) {
  const owners = parseOwners(env.ADMIN_OWNERS);
  if (!owners.length) return { error: 503 };
  const e = normalizeEmail(email);
  if (!e) return { role: null };
  if (owners.includes(e)) return { role: "owner" };
  const row = await env.DB.prepare("SELECT email FROM admins WHERE email = ?").bind(e).first();
  return { role: row ? "admin" : null };
}

export async function listAdmins(env) {
  const owners = parseOwners(env.ADMIN_OWNERS);
  const { results } = await env.DB.prepare("SELECT email, added_at, added_by FROM admins ORDER BY email").all();
  return { owners, admins: results.filter((r) => !owners.includes(r.email)) };
}

// Registrerte brukere (deltakere og jury) som ikke allerede er administratorer, til valglisten
export async function adminCandidates(env) {
  const owners = parseOwners(env.ADMIN_OWNERS);
  const { results } = await env.DB.prepare(
    "SELECT email, name FROM users WHERE lower(email) NOT IN (SELECT email FROM admins) ORDER BY name, email LIMIT 500",
  ).all();
  return results.filter((u) => !owners.includes(u.email.toLowerCase()));
}

export async function addAdmin(env, owner, value) {
  const email = normalizeEmail(value);
  if (!email) return { error: "Skriv en gyldig e-postadresse" };
  if (parseOwners(env.ADMIN_OWNERS).includes(email)) return { error: "Adressen er allerede eier" };
  const row = await env.DB.prepare("INSERT INTO admins (email, added_by) VALUES (?, ?) ON CONFLICT (email) DO NOTHING RETURNING email")
    .bind(email, owner.email).first();
  if (!row) return { error: "Adressen er allerede administrator" };
  await audit(env, owner.email, "La til administrator", email, email);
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
