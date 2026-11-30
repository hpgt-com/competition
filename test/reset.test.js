// Nullstillingen til neste år og eksempeldataene mot det ekte skjemaet (migrations/ i SQLite), etter at en jurygruppe
// har levert. Triggerne låser poengene til grupper som har levert, så rekkefølgen på slettingen betyr noe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resetForNextYear } from "../src/worker/lifecycle.js";
import { DEFAULT_SETTINGS } from "../src/settings.js";
import { sampleData } from "../scripts/lib/sample.mjs";

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  return db;
}

// Det Workeren bruker av D1: prepare/bind/first/run og batch (én transaksjon)
function d1(db) {
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind: (...a) => ((args = a), s),
      first: (col) => {
        const row = db.prepare(sql).get(...args);
        return col ? (row?.[col] ?? null) : (row ?? null);
      },
      all: () => ({ results: db.prepare(sql).all(...args) }),
      run: () => db.prepare(sql).run(...args),
    };
    return s;
  };
  return {
    prepare,
    batch: async (stmts) => {
      db.exec("BEGIN");
      try {
        for (const s of stmts) s.run();
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}

function delivered(db) {
  db.exec(`INSERT INTO users (id, email, name) VALUES ('u1', 'a@example.com', 'A');
    INSERT INTO entries (id, user_id, category, title, url, status, file_key, file_name, file_type, file_size, part_size, consent_at)
      VALUES ('e1', 'u1', 'foto', 'T', '', 'approved', 'k', 'f.png', 'image/png', 1, 5242880, '2027-01-01T00:00:00.000Z');
    INSERT INTO jury_groups (id, name, email, members, share_foto, share_film, share_reels) VALUES ('g1', 'G', 'g@example.com', '[]', 100, 100, 100);
    INSERT INTO jury_scores (group_id, entry_id, c1, c2, c3, c4, reason, inhabil, updated_by) VALUES ('g1', 'e1', 5, 5, 5, 5, '', 0, 'G');
    UPDATE jury_groups SET delivered_at = '2027-11-01T00:00:00.000Z', delivered_by = 'G' WHERE id = 'g1';`);
  assert.throws(() => db.exec("DELETE FROM jury_scores"), /levert og låst/, "poengene er låst");
}

test("nullstillingen virker etter at en jurygruppe har levert", async () => {
  const db = database();
  delivered(db);
  db.prepare("INSERT INTO settings (key, value, updated_by) VALUES ('wiped_at', '\"2028-01-01T00:00:00.000Z\"', 'x')").run();
  let reset = false;
  const r = await resetForNextYear({ DB: d1(db) }, { email: "admin@example.com" }, DEFAULT_SETTINGS, { reset: async () => { reset = true; } });
  assert.deepEqual(r, { ok: true, year: DEFAULT_SETTINGS.year + 1 });
  assert.ok(reset);
  for (const t of ["jury_scores", "jury_groups", "entries", "users"]) assert.equal(db.prepare(`SELECT count(*) n FROM ${t}`).get().n, 0, t);
});

test("eksempeldataene kan legges inn på nytt over levert jury", () => {
  const db = database();
  delivered(db);
  const { sql } = sampleData();
  for (let i = 0; i < 2; i++) {
    db.exec("BEGIN");
    db.exec(sql);
    db.exec("COMMIT");
  }
  assert.equal(db.prepare("SELECT count(*) n FROM entries").get().n, 19);
  assert.equal(db.prepare("SELECT count(*) n FROM jury_groups WHERE delivered_at IS NOT NULL").get().n, 2);
});
