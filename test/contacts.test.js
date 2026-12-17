// Kontaktene (Admin → Kontakter) mot det ekte skjemaet: kontroll av skjemaet, datoene som følger statusen, og logg
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseContactForm, stamps, listContacts, createContact, updateContact, deleteContact, stepStatus, setStep } from "../src/worker/contacts.js";

function env() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind: (...a) => ((args = a), s),
      first: () => db.prepare(sql).get(...args) ?? null,
      all: () => ({ results: db.prepare(sql).all(...args) }),
      run: () => db.prepare(sql).run(...args),
    };
    return s;
  };
  return { DB: { prepare }, db };
}
const form = (o) => new Map(Object.entries(o));
const admin = { email: "eier@example.com" };

test("skjemaet: type, status, navn og e-post kontrolleres", () => {
  assert.deepEqual(parseContactForm(form({ kind: "jury", status: "planlagt", name: " Harstad  Fotoklubb ", email: "Post@HAFK.no", person: "", note: "Spør styret" })).value,
    { kind: "jury", status: "planlagt", name: "Harstad Fotoklubb", person: "", email: "post@hafk.no", note: "Spør styret", offer: "" });
  assert.equal(parseContactForm(form({ kind: "sponsor", status: "ja", name: "A", offer: " 3 sekker\nog 3 bøker " })).value.offer, "3 sekker og 3 bøker", "bidraget er én linje");
  assert.match(parseContactForm(form({ kind: "x", status: "planlagt", name: "A" })).error, /Velg jury/);
  assert.match(parseContactForm(form({ kind: "jury", status: "toString", name: "A" })).error, /Ukjent status/);
  assert.match(parseContactForm(form({ kind: "jury", status: "planlagt", name: " " })).error, /Skriv hvem/);
  assert.match(parseContactForm(form({ kind: "jury", status: "planlagt", name: "A", email: "ikke en adresse" })).error, /Ugyldig e-post/);
  assert.equal(parseContactForm(form({ kind: "sponsor", status: "sendt", name: "A", email: "" })).value.email, "", "e-post er valgfri");
});

test("datoene følger statusen", () => {
  const now = "2026-12-16T17:00:00.000Z";
  assert.deepEqual(stamps("planlagt", {}, now), { sent_at: null, replied_at: null });
  assert.deepEqual(stamps("sendt", {}, now), { sent_at: now, replied_at: null });
  assert.deepEqual(stamps("ja", { sent_at: "2026-12-01T10:00:00.000Z" }, now), { sent_at: "2026-12-01T10:00:00.000Z", replied_at: now });
  assert.deepEqual(stamps("nei", { sent_at: "a", replied_at: "b" }, now), { sent_at: "a", replied_at: "b" }, "beholder datoen for svaret");
  assert.deepEqual(stamps("ingen", { sent_at: "a", replied_at: "b" }, now), { sent_at: "a", replied_at: null });
});

test("legge til, endre og slette, med logg", async () => {
  const e = env();
  const id = await createContact(e, admin, { kind: "jury", status: "planlagt", name: "Harstad Tidende", person: "", email: "redaksjonen@ht.no", note: "" });
  await updateContact(e, admin, id, { kind: "jury", status: "sendt", name: "Harstad Tidende", person: "", email: "redaksjonen@ht.no", note: "Frist 8. januar" });
  let [c] = await listContacts(e);
  assert.equal(c.status, "sendt");
  assert.ok(c.sent_at);
  assert.equal(c.note, "Frist 8. januar");
  await updateContact(e, admin, id, { kind: "jury", status: "ja", name: "Harstad Tidende", person: "", email: "redaksjonen@ht.no", note: "" });
  [c] = await listContacts(e);
  assert.ok(c.replied_at);
  assert.deepEqual(await updateContact(e, admin, "00000000-0000-0000-0000-000000000000", c), { error: "Fant ikke kontakten" });
  assert.deepEqual(await deleteContact(e, admin, id), { ok: true });
  assert.equal((await listContacts(e)).length, 0);
  const log = e.db.prepare("SELECT action, details FROM audit_log ORDER BY id").all().map((r) => `${r.action}: ${r.details}`);
  assert.deepEqual(log, ["La til kontakt: Harstad Tidende: Planlagt", "Endret kontakt: Harstad Tidende: Sendt", "Endret kontakt: Harstad Tidende: Ja", "Slettet kontakt: Harstad Tidende"]);
});

test("det sponsoren bidrar med lagres og logges når det endres", async () => {
  const e = env();
  const v = { kind: "sponsor", status: "ja", name: "Syride", person: "", email: "", note: "" };
  const id = await createContact(e, admin, { ...v, offer: "3 sekker (264 euro)" });
  await updateContact(e, admin, id, { ...v, offer: "3 sekker (264 euro)", note: "Sendes i januar" });
  await updateContact(e, admin, id, { ...v, offer: "3 sekker og 3 bøker (264 euro)" });
  await updateContact(e, admin, id, { ...v, offer: "" });
  assert.equal((await listContacts(e))[0].offer, "");
  const log = e.db.prepare("SELECT details FROM audit_log ORDER BY id").all().map((r) => r.details);
  assert.deepEqual(log, ["Syride: Ja. Bidrar med: 3 sekker (264 euro)", "Syride: Ja", "Syride: Ja. Bidrar med: 3 sekker og 3 bøker (264 euro)", "Syride: Ja. Bidrar med: (fjernet)"]);
});

test("hakene styrer statusen: spurt, ja og nei", () => {
  assert.equal(stepStatus("planlagt", "spurt", true), "sendt");
  assert.equal(stepStatus("ja", "spurt", true), "ja", "spurt beholder svaret");
  assert.equal(stepStatus("ja", "spurt", false), "planlagt");
  assert.equal(stepStatus("planlagt", "ja", true), "ja");
  assert.equal(stepStatus("ja", "ja", false), "sendt");
  assert.equal(stepStatus("nei", "ja", false), "nei", "fjerne ja rører ikke et nei");
  assert.equal(stepStatus("ja", "nei", true), "nei");
  assert.equal(stepStatus("sendt", "logo", true), "sendt");
});

test("hakene: dato, bare for riktig type, og logg", async () => {
  const e = env();
  const now = "2026-12-16T18:00:00.000Z";
  const s = await createContact(e, admin, { kind: "sponsor", status: "planlagt", name: "Madsen Luftsport", person: "", email: "", note: "" });
  const j = await createContact(e, admin, { kind: "jury", status: "planlagt", name: "Harstad Fotoklubb", person: "", email: "", note: "" });
  const get = (id) => e.db.prepare("SELECT * FROM contacts WHERE id = ?").get(id);
  assert.deepEqual(await setStep(e, admin, s, "ja", true, now), { ok: true });
  assert.equal(get(s).status, "ja");
  assert.equal(get(s).sent_at, now, "et ja betyr at de er spurt");
  assert.equal(get(s).replied_at, now);
  await setStep(e, admin, s, "mottatt", true, now);
  assert.equal(get(s).prize_received_at, now);
  await setStep(e, admin, s, "mottatt", true, "2027-01-01T00:00:00.000Z");
  assert.equal(get(s).prize_received_at, now, "samme hake to ganger endrer ingenting");
  await setStep(e, admin, s, "mottatt", false, now);
  assert.equal(get(s).prize_received_at, null);
  await setStep(e, admin, s, "spurt", false, now);
  assert.deepEqual([get(s).status, get(s).sent_at, get(s).replied_at], ["planlagt", null, null]);
  assert.deepEqual(await setStep(e, admin, j, "avtalt", true, now), { error: "Haken gjelder ikke denne typen kontakt" });
  assert.deepEqual(await setStep(e, admin, j, "toString", true, now), { error: "Ukjent hake" });
  assert.deepEqual(await setStep(e, admin, "00000000-0000-0000-0000-000000000000", "logo", true, now), { error: "Fant ikke kontakten" });
  await setStep(e, admin, j, "logo", true, now);
  assert.equal(get(j).logo_at, now);
  const log = e.db.prepare("SELECT details FROM audit_log WHERE action = 'Endret kontakt' ORDER BY id").all().map((r) => r.details);
  assert.deepEqual(log, ["Madsen Luftsport: Ja krysset av", "Madsen Luftsport: Premie mottatt krysset av", "Madsen Luftsport: Premie mottatt fjernet", "Madsen Luftsport: Spurt fjernet", "Harstad Fotoklubb: Logo mottatt krysset av"]);
});
