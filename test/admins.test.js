// Administratorene (beslutning 0008) mot det ekte skjemaet: eierne fra ADMIN_OWNERS, administratorer i tabellen,
// at bare gyldige adresser legges til, at alt logges, og at admin er stengt uten eiere
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseOwners, adminRole, listAdmins, adminCandidates, addAdmin, removeAdmin } from "../src/worker/admins.js";

function env(owners) {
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
  return { ADMIN_OWNERS: owners, DB: { prepare }, db };
}

const owner = { email: "eier@example.com", role: "owner" };

test("eierne leses fra ADMIN_OWNERS, uten dubletter og ugyldige adresser", () => {
  assert.deepEqual(parseOwners(" Eier@Example.com, annen@example.com eier@example.com, ikke-en-adresse "), ["eier@example.com", "annen@example.com"]);
  assert.deepEqual(parseOwners(undefined), []);
});

test("uten eiere er admin stengt, også for adresser i tabellen", async () => {
  const e = env("");
  e.db.prepare("INSERT INTO admins (email, added_by) VALUES (?, ?)").run("ola@example.com", "eier@example.com");
  assert.deepEqual(await adminRole(e, "ola@example.com"), { error: 503 });
});

test("roller: eier, administrator eller ingen", async () => {
  const e = env("eier@example.com");
  assert.equal((await adminRole(e, "EIER@example.com")).role, "owner");
  assert.equal((await adminRole(e, "ola@example.com")).role, null);
  assert.deepEqual(await addAdmin(e, owner, " Ola@Example.com "), { ok: true });
  assert.equal((await adminRole(e, "ola@example.com")).role, "admin");
  assert.match((await addAdmin(e, owner, "ola@example.com")).error, /allerede administrator/);
  assert.match((await addAdmin(e, owner, "eier@example.com")).error, /allerede eier/);
  assert.match((await addAdmin(e, owner, "ikke en adresse")).error, /gyldig/);
  assert.deepEqual(await removeAdmin(e, owner, "ola@example.com"), { ok: true });
  assert.equal((await adminRole(e, "ola@example.com")).role, null);
  assert.match((await removeAdmin(e, owner, "ola@example.com")).error, /ikke administrator/);
  const log = e.db.prepare("SELECT actor, action, subject FROM audit_log ORDER BY id").all();
  assert.deepEqual(log.map((r) => ({ ...r })), [
    { actor: "eier@example.com", action: "La til administrator", subject: "ola@example.com" },
    { actor: "eier@example.com", action: "Fjernet administrator", subject: "ola@example.com" },
  ]);
});

test("listen og valglisten over registrerte brukere", async () => {
  const e = env("eier@example.com");
  for (const [id, email, name] of [["u1", "kari@example.com", "Kari"], ["u2", "eier@example.com", "Eier"], ["u3", "ola@example.com", "Ola"]]) {
    e.db.prepare("INSERT INTO users (id, email, name) VALUES (?, ?, ?)").run(id, email, name);
  }
  await addAdmin(e, owner, "ola@example.com");
  const { owners, admins } = await listAdmins(e);
  assert.deepEqual(owners, ["eier@example.com"]);
  assert.deepEqual(admins.map((a) => a.email), ["ola@example.com"]);
  assert.deepEqual((await adminCandidates(e)).map((u) => u.email), ["kari@example.com"], "ikke eiere eller de som allerede er administratorer");
});
