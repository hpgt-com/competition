// Kontaktene (Admin → Kontakter) mot det ekte skjemaet: kontroll av skjemaet, datoene som følger statusen, og logg
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseContactForm, stamps, listContacts, createContact, updateContact, deleteContact } from "../src/worker/contacts.js";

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
    { kind: "jury", status: "planlagt", name: "Harstad Fotoklubb", person: "", email: "post@hafk.no", note: "Spør styret" });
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
