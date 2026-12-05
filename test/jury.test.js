// Juryen og internettstemmingen uten nettleser: perioden, lås, ferdige vurderinger og skjemaet for grupper
import { test } from "node:test";
import assert from "node:assert/strict";
import { periodClosed, webVotingOpen, isComplete, locked, parseGroupForm, progressStatus, reminderText } from "../src/worker/jury.js";
import { normalizeEmail } from "../src/worker/auth.js";
import { DEFAULT_SETTINGS } from "../src/settings.js";

const at = (iso) => Date.parse(iso);

test("perioden for internettstemming og jury, i norsk tid", () => {
  const s = DEFAULT_SETTINGS; // 22. oktober til 20. november 2027 kl. 23:59
  assert.equal(webVotingOpen(s, at("2027-10-21T21:59:59Z")), false, "før midnatt norsk tid 22. oktober");
  assert.equal(webVotingOpen(s, at("2027-10-21T22:00:00Z")), true, "midnatt norsk tid (UTC+2)");
  assert.equal(webVotingOpen(s, at("2027-11-20T22:59:30Z")), true, "inne i siste minutt (UTC+1)");
  assert.equal(periodClosed(s, at("2027-11-20T23:00:00Z")), true, "stengt etter 23:59");
  assert.equal(webVotingOpen(s, at("2027-11-20T23:00:00Z")), false);
});

test("en vurdering er ferdig med fire poeng eller inhabil", () => {
  assert.equal(isComplete({ c1: 1, c2: 2, c3: 3, c4: 4, inhabil: 0 }), true);
  assert.equal(isComplete({ c1: 1, c2: null, c3: 3, c4: 4, inhabil: 0 }), false);
  assert.equal(isComplete({ inhabil: 1 }), true);
  assert.equal(isComplete(undefined), false);
});

test("låst når gruppen har levert eller perioden har stengt", () => {
  const open = at("2027-11-01T12:00:00Z");
  assert.equal(locked({ deliveredAt: null }, DEFAULT_SETTINGS, open), false);
  assert.equal(locked({ deliveredAt: "2027-11-01T10:00:00Z" }, DEFAULT_SETTINGS, open), true);
  assert.equal(locked({ deliveredAt: null }, DEFAULT_SETTINGS, at("2027-11-21T00:00:00Z")), true);
});

test("skjemaet for jurygrupper", () => {
  const form = (o) => new URLSearchParams({ name: "Foto", email: "J@Example.com", members: "Anne, , Ole ", share_foto: "100", share_film: "50", share_reels: "0", ...o });
  assert.deepEqual(parseGroupForm(form({}), normalizeEmail).group, {
    name: "Foto", email: "j@example.com", members: ["Anne", "Ole"], share: { foto: 100, film: 50, reels: 0 },
  });
  assert.ok(parseGroupForm(form({ name: " " }), normalizeEmail).error);
  assert.ok(parseGroupForm(form({ email: "x" }), normalizeEmail).error);
  assert.ok(parseGroupForm(form({ share_film: "101" }), normalizeEmail).error);
  assert.ok(parseGroupForm(form({ share_film: "1.5" }), normalizeEmail).error);
});

test("fremdriften for admin: vurdert, mangler eller inhabil, uten poeng", () => {
  assert.equal(progressStatus({ c1: 1, c2: 2, c3: 3, c4: 4, inhabil: 0, reason: "Hemmelig" }), "done");
  assert.equal(progressStatus({ c1: 1, c2: null, c3: 3, c4: 4, inhabil: 0 }), "missing");
  assert.equal(progressStatus({ inhabil: 1 }), "inhabil");
  assert.equal(progressStatus(undefined), "missing");
});

test("påminnelsen har antallet som gjenstår, fristen og lenken", () => {
  const group = { name: "Fotoklubben" };
  const t = reminderText({ group, settings: DEFAULT_SETTINGS, missing: 3, origin: "https://konkurranse.hpgt.com" });
  assert.match(t, /Hei, Fotoklubben!/);
  assert.match(t, /Det gjenstår 3 vurderinger, og fristen er 2027-11-20 kl\. 23:59\./);
  assert.match(t, /https:\/\/konkurranse\.hpgt\.com\/jury$/);
  assert.match(reminderText({ group, settings: DEFAULT_SETTINGS, missing: 1, origin: "x" }), /gjenstår 1 vurdering,/);
});
