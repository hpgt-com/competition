// Kontakter for jury og sponsorer (Admin → Kontakter): hvem arrangøren tenker å spørre, når e-posten ble sendt, og
// svaret. Ligger bare i databasen, aldri i repoet. Bare administratorer ser dem, og alle endringer logges.
import { audit } from "./audit.js";
import { normalizeEmail } from "./auth.js";

import { CONTACT_KINDS, CONTACT_STATUS } from "../contacts.js";

export { CONTACT_KINDS, CONTACT_STATUS };

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const cleanNote = (v) => String(v ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, 1000);

export function parseContactForm(form) {
  const kind = String(form.get("kind") ?? "");
  const status = String(form.get("status") ?? "planlagt");
  const name = clean(form.get("name"), 120);
  const rawEmail = clean(form.get("email"), 254);
  const email = rawEmail ? normalizeEmail(rawEmail) : "";
  const errors = [];
  if (!Object.hasOwn(CONTACT_KINDS, kind)) errors.push("Velg jury, sponsor eller annet");
  if (!Object.hasOwn(CONTACT_STATUS, status)) errors.push("Ukjent status");
  if (!name) errors.push("Skriv hvem kontakten er");
  if (rawEmail && !email) errors.push("Ugyldig e-postadresse");
  if (errors.length) return { error: errors.join(". ") };
  return { value: { kind, status, name, person: clean(form.get("person"), 120), email, note: cleanNote(form.get("note")) } };
}

// Datoene følger statusen: sendt settes første gang e-posten står som sendt (eller besvart), svar når statusen er ja eller nei
export function stamps(status, prev = {}, now = new Date().toISOString()) {
  const sent = status === "planlagt" ? null : prev.sent_at ?? now;
  const replied = status === "ja" || status === "nei" ? prev.replied_at ?? now : null;
  return { sent_at: sent, replied_at: replied };
}

export async function listContacts(env) {
  const { results } = await env.DB.prepare("SELECT * FROM contacts ORDER BY kind, name COLLATE NOCASE").all();
  return results;
}

export async function createContact(env, admin, v) {
  const id = crypto.randomUUID();
  const s = stamps(v.status);
  await env.DB.prepare(
    "INSERT INTO contacts (id, kind, name, person, email, status, sent_at, replied_at, note, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, v.kind, v.name, v.person, v.email, v.status, s.sent_at, s.replied_at, v.note, admin.email).run();
  await audit(env, admin.email, "La til kontakt", id, `${v.name}: ${CONTACT_STATUS[v.status]}`);
  return id;
}

export async function updateContact(env, admin, id, v) {
  const prev = await env.DB.prepare("SELECT * FROM contacts WHERE id = ?").bind(id).first();
  if (!prev) return { error: "Fant ikke kontakten" };
  const s = stamps(v.status, prev);
  await env.DB.prepare(
    "UPDATE contacts SET kind = ?, name = ?, person = ?, email = ?, status = ?, sent_at = ?, replied_at = ?, note = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_by = ? WHERE id = ?",
  ).bind(v.kind, v.name, v.person, v.email, v.status, s.sent_at, s.replied_at, v.note, admin.email, id).run();
  await audit(env, admin.email, "Endret kontakt", id, `${v.name}: ${CONTACT_STATUS[v.status]}`);
  return { ok: true };
}

export async function deleteContact(env, admin, id) {
  const row = await env.DB.prepare("DELETE FROM contacts WHERE id = ? RETURNING name").bind(id).first();
  if (!row) return { error: "Fant ikke kontakten" };
  await audit(env, admin.email, "Slettet kontakt", id, row.name);
  return { ok: true };
}
