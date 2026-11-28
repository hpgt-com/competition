// Innstillingene (src/settings.js): standardverdier, sammenslåing med lagrede verdier, kontroll og datoer
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, mergeSettings, validateSettings, formatDate, addDays, formatSize, groupShare } from "../src/settings.js";

test("standardverdiene er gyldige og som i prototypen", () => {
  assert.deepEqual(validateSettings(DEFAULT_SETTINGS), []);
  assert.equal(DEFAULT_SETTINGS.deadline, "2027-10-15T18:00");
  assert.equal(DEFAULT_SETTINGS.webTo, "2027-11-20T23:59");
  assert.equal(DEFAULT_SETTINGS.wJ, 60);
  assert.equal(DEFAULT_SETTINGS.wN, 10);
});

test("lagrede verdier legges over, ukjente nøkler og feil typer ignoreres", () => {
  const s = mergeSettings({ maxPerCat: 2, wJ: "90", evil: "<script>", prizes: { foto: ["Gavekort", 5] } });
  assert.equal(s.maxPerCat, 2);
  assert.equal(s.wJ, 60, "tekst i stedet for tall ignoreres");
  assert.equal(s.evil, undefined);
  assert.deepEqual(s.prizes.foto, ["Gavekort", "", ""]);
  assert.deepEqual(s.prizes.film, ["", "", ""]);
  assert.deepEqual(mergeSettings(null), DEFAULT_SETTINGS);
  assert.notEqual(mergeSettings(null).prizes, DEFAULT_SETTINGS.prizes, "standardverdiene endres ikke");
});

for (const [what, change] of [
  ["perioden baklengs", { periodFrom: "2027-11-01" }],
  ["internettstemmingen før fristen", { webFrom: "2027-10-01" }],
  ["internettstemmingen etter kåringen", { webTo: "2027-11-28T12:00" }],
  ["vekter over 100", { wJ: 70, wN: 40 }],
  ["vekter som ikke er tiere", { wJ: 65 }],
  ["ugyldig dato", { deadline: "15.10.2027" }],
  ["ukjent modus", { mode: "random" }],
  ["for mange bidrag", { maxPerCat: 9 }],
  ["for lang tekst", { contact: "x".repeat(201) }],
]) {
  test(`kontrollen stopper ${what}`, () => {
    assert.ok(validateSettings({ ...DEFAULT_SETTINGS, ...change }).length > 0);
  });
}

test("datoer på norsk uten tidssone", () => {
  assert.equal(formatDate("2027-10-15T18:00"), "15. oktober 2027 kl. 18:00");
  assert.equal(formatDate("2027-01-01"), "1. januar 2027");
  assert.equal(formatDate(""), "");
  assert.equal(addDays("2027-11-27", 90), "2028-02-25");
  assert.equal(formatSize(4000), "4,0 GB");
  assert.equal(formatSize(50), "50 MB");
});

test("andelen per jurygruppe i prosent av kategorien", () => {
  const groups = [{ share: { foto: 50, film: 100 } }, { share: { foto: 50, film: 0 } }];
  assert.equal(groupShare(groups, groups[0], "foto"), 50);
  assert.equal(groupShare(groups, groups[1], "film"), 0);
  assert.equal(groupShare(groups, groups[0], "reels"), 0);
});

test("fristen for sletting av personopplysninger", async () => {
  const { deletionDue } = await import("../src/worker/lifecycle.js");
  const s = mergeSettings({}); // kåring 27. november 2027, 90 dager: 25. februar 2028
  assert.equal(deletionDue(s, Date.parse("2028-02-25T22:00:00Z")), false, "siste dag, norsk tid");
  assert.equal(deletionDue(s, Date.parse("2028-02-25T23:00:00Z")), true, "dagen etter");
});
