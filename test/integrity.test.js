// Konkurransens integritet og opprydding mot det ekte skjemaet: én nettstemme per postkasse, grensen per kategori ved
// samtidige forespørsler, ingen poeng i loggen, og hva som blir borte når personopplysningene slettes
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_SETTINGS } from "../src/settings.js";
import { mailboxKey } from "../src/worker/auth.js";
import { castVote } from "../src/worker/webvote.js";
import { createEntry } from "../src/worker/entries.js";
import { saveScore } from "../src/worker/jury.js";
import { deletionLate, nightlyCleanup, wipePersonalData } from "../src/worker/lifecycle.js";

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind: (...a) => ((args = a), s),
      first: async (col) => {
        const row = db.prepare(sql).get(...args);
        return col ? (row?.[col] ?? null) : (row ?? null);
      },
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => db.prepare(sql).run(...args),
    };
    return s;
  };
  const batch = async (stmts) => {
    for (const s of stmts) await s.run();
  };
  const aborted = [];
  const upload = (id) => ({ uploadId: id, abort: async () => void aborted.push(id) });
  let n = 0;
  const MEDIA = {
    createMultipartUpload: async () => upload(`u${++n}`),
    resumeMultipartUpload: (key, id) => upload(id),
    list: async () => ({ objects: [], truncated: false }),
    delete: async () => {},
  };
  return { DB: { prepare, batch }, MEDIA, db, aborted };
}

const addUser = (e, id, email) => e.db.prepare("INSERT INTO users (id, email, name) VALUES (?, ?, ?)").run(id, email, id);
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const addEntry = (e, id, user, { status = "approved", created = "2027-10-01T00:00:00.000Z", upload = null } = {}) =>
  e.db.prepare(
    `INSERT INTO entries (id, user_id, category, title, url, status, file_key, file_name, file_type, file_size, part_size, upload_id, created_at, consent_at)
     VALUES (?, ?, 'foto', 'T', '', ?, ?, 'f.png', 'image/png', 1, 5242880, ?, ?, ?)`,
  ).run(id, user, status, `k-${id}`, upload, created, created);
const VOTING = Date.parse("2027-11-01T12:00:00Z");

test("postkassen: merker etter pluss, og punktum hos Gmail", () => {
  assert.equal(mailboxKey("Kari+1@Example.com"), "kari@example.com");
  assert.equal(mailboxKey("k.a.ri+x@googlemail.com"), "kari@gmail.com");
  assert.equal(mailboxKey("ola.nordmann@example.com"), "ola.nordmann@example.com", "punktum betyr noe hos andre");
  assert.equal(mailboxKey("+@example.com"), "+@example.com");
});

test("én nettstemme per postkasse, også når adressen skrives på flere måter", async () => {
  const e = setup();
  addUser(e, "a", "deltaker@gmail.com");
  addUser(e, "b", "kari@gmail.com");
  addUser(e, "c", "k.ari+2@gmail.com");
  addUser(e, "d", "del.taker+x@gmail.com");
  addEntry(e, uuid(1), "a");
  addEntry(e, uuid(2), "a");
  const vote = (id, email, entry) => castVote(e, { id, email }, "foto", entry, DEFAULT_SETTINGS, VOTING);
  assert.deepEqual(await vote("b", "kari@gmail.com", uuid(1)), { ok: true });
  assert.deepEqual(await vote("b", "kari@gmail.com", uuid(2)), { ok: true }, "samme person kan endre stemmen");
  assert.match((await vote("c", "k.ari+2@gmail.com", uuid(1))).error, /samme postkasse/);
  assert.match((await vote("d", "del.taker+x@gmail.com", uuid(1))).error, /eget bidrag/);
  assert.equal(e.db.prepare("SELECT COUNT(*) AS n FROM web_votes").get().n, 1);
});

test("grensen per kategori holder når alle forespørslene har passert den første sjekken", async () => {
  const e = setup();
  addUser(e, "a", "a@example.com");
  const entry = { category: "foto", title: "T", description: "", url: "", file: { name: "f.png", type: "image/png", size: 10 } };
  const made = await Promise.all([1, 2, 3, 4].map(() => createEntry(e, { id: "a", email: "a@example.com" }, entry, { ...DEFAULT_SETTINGS, maxPerCat: 1 })));
  assert.equal(made.filter(Boolean).length, 1);
  assert.equal(e.aborted.length, 3, "opplastingene som ikke ble noe av, avbrytes i R2");
});

test("loggen har hvem som vurderte hva, men aldri poengene", async () => {
  const e = setup();
  addUser(e, "a", "a@example.com");
  addEntry(e, uuid(1), "a");
  e.db.exec("INSERT INTO jury_groups (id, name, email) VALUES ('g', 'Juryen', 'j@example.com')");
  const form = new URLSearchParams({ c1: "9", c2: "8", c3: "7", c4: "6", reason: "Hemmelig" });
  const group = { id: "g", name: "Juryen", share: { foto: 100 } };
  assert.deepEqual(await saveScore(e, group, { id: uuid(1), category: "foto" }, form, "Kari", DEFAULT_SETTINGS, VOTING), { ok: true });
  const row = e.db.prepare("SELECT actor, action, subject, details FROM audit_log").get();
  assert.deepEqual({ ...row }, { actor: "Kari (Juryen)", action: "Lagret juryvurdering", subject: uuid(1), details: null });
});

test("nattlig opprydding: utløpte innlogginger og opplastinger eldre enn en uke", async () => {
  const e = setup();
  const now = Date.parse("2027-10-10T03:17:00Z");
  addUser(e, "a", "a@example.com");
  addUser(e, "b", "b@example.com");
  addEntry(e, uuid(1), "a", { status: "uploading", created: "2027-10-02T00:00:00.000Z", upload: "gammel" });
  addEntry(e, uuid(2), "b", { status: "uploading", created: "2027-10-09T00:00:00.000Z", upload: "ny" });
  for (const [id, exp] of [["gammel", "2027-10-01T00:00:00.000Z"], ["ny", "2027-10-20T00:00:00.000Z"]]) {
    e.db.prepare("INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, 'a', ?)").run(id, exp);
  }
  assert.deepEqual(await nightlyCleanup(e, now), { uploads: 1 });
  assert.deepEqual(e.aborted, ["gammel"]);
  assert.deepEqual(e.db.prepare("SELECT status FROM entries ORDER BY id").all().map((r) => r.status), ["withdrawn", "uploading"]);
  assert.deepEqual(e.db.prepare("SELECT id_hash FROM sessions").all().map((r) => r.id_hash), ["ny"]);
});

test("slettingen tar også e-postadressene til administratorene i loggen, og resten av loggen er låst", async () => {
  const e = setup();
  const log = (actor, action, subject, details) => e.db.prepare("INSERT INTO audit_log (actor, action, subject, details) VALUES (?, ?, ?, ?)").run(actor, action, subject, details);
  log("eier@example.com", "La til administrator", "ola@example.com", "ola@example.com: Administrator");
  log("eier@example.com", "Endret innstillingene", "settings", "{}");
  assert.throws(() => e.db.exec("UPDATE audit_log SET actor = '(slettet)', details = 'x' WHERE action = 'Endret innstillingene'"), /kan ikke endres/);
  assert.throws(() => e.db.exec("UPDATE audit_log SET details = 'x' WHERE action = 'La til administrator'"), /kan ikke endres/);
  await wipePersonalData(e, "eier@example.com");
  const rows = e.db.prepare("SELECT actor, subject, details FROM audit_log ORDER BY id").all().map((r) => ({ ...r }));
  assert.deepEqual(rows[0], { actor: "(slettet)", subject: "(slettet)", details: "(slettet)" });
  assert.deepEqual(rows[1], { actor: "(slettet)", subject: "settings", details: "{}" });
  assert.doesNotMatch(JSON.stringify(rows), /@/);
});

test("overvåkingen ser når slettingen er mer enn to døgn for sen", async () => {
  const e = setup();
  const due = Date.parse(`${DEFAULT_SETTINGS.eventDate}T00:00:00Z`) + (DEFAULT_SETTINGS.deleteAfterDays + 1) * 86_400_000;
  assert.equal(await deletionLate(e, due + 86_400_000), false);
  assert.equal(await deletionLate(e, due + 3 * 86_400_000), true);
  await wipePersonalData(e, "system");
  assert.equal(await deletionLate(e, due + 3 * 86_400_000), false);
});

test("samtidige kommandoer i kåringen tas én om gangen, så ingen steg blir borte", async () => {
  const { VoteRoom } = await import("../src/worker/room.js");
  const room = Object.create(VoteRoom.prototype);
  room.queue = Promise.resolve();
  let steps = 0;
  room.run = async (action) => {
    const read = steps;
    await new Promise((r) => setTimeout(r, 5));
    if (action === "feil") throw new Error("feil");
    steps = read + 1;
  };
  const results = await Promise.allSettled(["next", "next", "feil", "next"].map((a) => room.command(a, {}, "a")));
  assert.deepEqual(results.map((r) => r.status), ["fulfilled", "fulfilled", "rejected", "fulfilled"]);
  assert.equal(steps, 3);
});
