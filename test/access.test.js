// Oppdelt tilgang i admin (src/access.js): hvilken del hver adresse hører til, og hvem som slipper inn
import { test } from "node:test";
import assert from "node:assert/strict";
import { areaFor, allowed, parseAreas, presetName, ALL_AREAS, PRESETS } from "../src/access.js";

test("adressene hører til riktig del av admin, og ukjente adresser krever alt", () => {
  assert.equal(areaFor("/admin"), "home");
  assert.equal(areaFor("/admin/mer"), "mer");
  assert.equal(areaFor("/admin/bidrag"), "bidrag");
  assert.equal(areaFor("/admin/bidrag/0b8f0c1e-0000-4000-8000-000000000000"), "bidrag");
  assert.deepEqual(areaFor("/admin/bidrag/0b8f0c1e-0000-4000-8000-000000000000/fil"), ["bidrag", "publiser"]);
  assert.equal(areaFor("/admin/jury/x/paaminn"), "jury");
  for (const p of ["/kontroll", "/fjernkontroll", "/skjerm", "/skjerm/qr.svg", "/ws/skjerm", "/api/show", "/api/show/reset"]) assert.equal(areaFor(p), "karing", p);
  for (const p of ["/admin/publiser", "/admin/publiser/visning", "/api/admin/publish"]) assert.equal(areaFor(p), "publiser", p);
  for (const p of ["/admin/aar", "/admin/sikkerhetskopi", "/admin/gjenopprett", "/admin/slett", "/admin/nullstill", "/admin/logg"]) assert.equal(areaFor(p), "data", p);
  for (const p of ["/admin/tilgang", "/admin/tilgang/deler", "/admin/innstillinger", "/admin/premier", "/admin/kontakter", "/admin/medlemmer/krav", "/api/admin/members", "/admin/testfase"]) assert.equal(areaFor(p), "oppsett", p);
  assert.equal(areaFor("/admin/noe-nytt"), "all");
});

test("en godkjenner slipper bare inn til bidragene, eierne til alt", () => {
  const godkjenner = { role: "admin", areas: ["bidrag"] };
  assert.ok(allowed(godkjenner, areaFor("/admin/bidrag")));
  assert.ok(allowed(godkjenner, areaFor("/admin/bidrag/x/fil")));
  assert.ok(allowed(godkjenner, "home"));
  for (const p of ["/admin/jury", "/kontroll", "/api/show", "/admin/innstillinger", "/admin/tilgang", "/admin/logg", "/admin/mer", "/admin/noe-nytt"]) assert.ok(!allowed(godkjenner, areaFor(p)), p);
  const publisher = { role: "admin", areas: ["publiser"] };
  assert.ok(allowed(publisher, areaFor("/admin/bidrag/x/fil")), "bildene i forhåndsvisningen av publiseringen");
  assert.ok(!allowed(publisher, areaFor("/admin/bidrag")));
  assert.ok(allowed({ role: "admin", areas: ALL_AREAS }, "all"));
  assert.ok(allowed({ role: "owner", areas: [] }, "all"));
  assert.ok(!allowed(null, "home"));
});

test("delene leses trygt, og de ferdige oppsettene får navn", () => {
  assert.deepEqual(parseAreas("jury,bidrag,ukjent"), ["bidrag", "jury"]);
  assert.deepEqual(parseAreas(["data", "<x>"]), ["data"]);
  assert.deepEqual(parseAreas(null), []);
  assert.equal(presetName(["bidrag"]), "Godkjenner");
  assert.equal(presetName(["karing"]), "Kåringsleder");
  assert.equal(presetName([...ALL_AREAS]), "Administrator");
  assert.equal(presetName(["bidrag", "jury"]), "Egendefinert");
  assert.equal(presetName([]), "Ingen tilgang");
  assert.equal(PRESETS.length, 3);
});
