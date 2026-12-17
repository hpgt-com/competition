// Kontakter for jury og sponsorer (Admin → Kontakter): hvem arrangøren tenker å spørre, når e-posten ble sendt, og
// svaret. Ligger bare i databasen, aldri i repoet. Bare administratorer ser dem, og alle endringer logges.
import { audit } from "./audit.js";
import { normalizeEmail } from "./auth.js";

import { CONTACT_KINDS, CONTACT_STATUS, CONTACT_STEPS, stepDone } from "../contacts.js";

export { CONTACT_KINDS, CONTACT_STATUS, CONTACT_STEPS };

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
  return { value: { kind, status, name, person: clean(form.get("person"), 120), email, note: cleanNote(form.get("note")), offer: clean(form.get("offer"), 300) } };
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
    "INSERT INTO contacts (id, kind, name, person, email, status, sent_at, replied_at, note, offer, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, v.kind, v.name, v.person, v.email, v.status, s.sent_at, s.replied_at, v.note, v.offer ?? "", admin.email).run();
  await audit(env, admin.email, "La til kontakt", id, `${v.name}: ${CONTACT_STATUS[v.status]}${v.offer ? `. Bidrar med: ${v.offer}` : ""}`);
  return id;
}

export async function updateContact(env, admin, id, v) {
  const prev = await env.DB.prepare("SELECT * FROM contacts WHERE id = ?").bind(id).first();
  if (!prev) return { error: "Fant ikke kontakten" };
  const s = stamps(v.status, prev);
  await env.DB.prepare(
    "UPDATE contacts SET kind = ?, name = ?, person = ?, email = ?, status = ?, sent_at = ?, replied_at = ?, note = ?, offer = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_by = ? WHERE id = ?",
  ).bind(v.kind, v.name, v.person, v.email, v.status, s.sent_at, s.replied_at, v.note, v.offer ?? "", admin.email, id).run();
  // Det kontakten bidrar med, logges i sin helhet når det endres, så loggen viser hva som er avtalt og når
  const offer = (v.offer ?? "") !== (prev.offer ?? "") ? `. Bidrar med: ${v.offer || "(fjernet)"}` : "";
  await audit(env, admin.email, "Endret kontakt", id, `${v.name}: ${CONTACT_STATUS[v.status]}${offer}`);
  return { ok: true };
}

export async function deleteContact(env, admin, id) {
  const row = await env.DB.prepare("DELETE FROM contacts WHERE id = ? RETURNING name").bind(id).first();
  if (!row) return { error: "Fant ikke kontakten" };
  await audit(env, admin.email, "Slettet kontakt", id, row.name);
  return { ok: true };
}

// Én hake krysses av eller fjernes. «on» er ønsket tilstand, så et dobbeltklikk eller en gammel fane gjør ingen skade.
// Spurt av: tilbake til planlagt. Ja eller Nei av: tilbake til sendt.
export function stepStatus(status, step, on) {
  if (step === "spurt") return on ? (status === "planlagt" ? "sendt" : status) : "planlagt";
  if (step === "ja" || step === "nei") return on ? step : status === step ? "sendt" : status;
  return status;
}

export async function setStep(env, admin, id, step, on, now = new Date().toISOString()) {
  if (!Object.hasOwn(CONTACT_STEPS, step)) return { error: "Ukjent hake" };
  const prev = await env.DB.prepare("SELECT * FROM contacts WHERE id = ?").bind(id).first();
  if (!prev) return { error: "Fant ikke kontakten" };
  const def = CONTACT_STEPS[step];
  if (!def.kinds.includes(prev.kind)) return { error: "Haken gjelder ikke denne typen kontakt" };
  if (stepDone(prev, step) === on) return { ok: true };
  if (def.column) {
    await env.DB.prepare(`UPDATE contacts SET ${def.column} = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_by = ? WHERE id = ?`)
      .bind(on ? now : null, admin.email, id).run();
  } else {
    const status = stepStatus(prev.status, step, on);
    const s = stamps(status, prev, now);
    await env.DB.prepare("UPDATE contacts SET status = ?, sent_at = ?, replied_at = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_by = ? WHERE id = ?")
      .bind(status, s.sent_at, s.replied_at, admin.email, id).run();
  }
  await audit(env, admin.email, "Endret kontakt", id, `${prev.name}: ${def.label} ${on ? "krysset av" : "fjernet"}`);
  return { ok: true };
}
