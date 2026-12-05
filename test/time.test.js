// Testfasene i testmiljøet (src/time.js): tidspunktet havner midt i riktig fase for datoene i innstillingene
import { test } from "node:test";
import assert from "node:assert/strict";
import { phaseInstant, utcToOslo, osloToUtc, TEST_PHASES } from "../src/time.js";
import { DEFAULT_SETTINGS, validateSettings } from "../src/settings.js";
import { deadlinePassed } from "../src/worker/entries.js";
import { webVotingOpen, periodClosed } from "../src/worker/jury.js";

const s = DEFAULT_SETTINGS;

test("fasene i rekkefølge, med ekte dato først", () => {
  assert.deepEqual(TEST_PHASES.map(([id]) => id), ["", "innsending", "jury", "kaaring"]);
  assert.ok(Number.isNaN(phaseInstant(s, "")));
  assert.ok(Number.isNaN(phaseInstant(s, "ukjent")));
});

test("innsending: før fristen, og internettstemmingen er ikke åpnet", () => {
  const t = phaseInstant(s, "innsending");
  assert.equal(deadlinePassed(s, t), false);
  assert.equal(webVotingOpen(s, t), false);
  assert.equal(utcToOslo(t), "2027-10-14T18:00");
});

test("jury: etter fristen, internettstemmingen er åpen og juryene kan vurdere", () => {
  const t = phaseInstant(s, "jury");
  assert.equal(deadlinePassed(s, t), true);
  assert.equal(webVotingOpen(s, t), true);
  assert.equal(periodClosed(s, t), false);
});

test("kåring: alt før kåringen er stengt", () => {
  const t = phaseInstant(s, "kaaring");
  assert.equal(deadlinePassed(s, t), true);
  assert.equal(webVotingOpen(s, t), false);
  assert.equal(periodClosed(s, t), true);
  assert.equal(utcToOslo(t), "2027-11-27T18:00");
});

test("gjelder for alle gyldige innstillinger, også når fasene er én dag lange", () => {
  const tight = { ...s, periodTo: "2027-03-01", deadline: "2027-03-01T23:59", webFrom: "2027-03-02", webTo: "2027-03-02T23:59", eventDate: "2027-03-03" };
  assert.deepEqual(validateSettings(tight), []);
  assert.equal(deadlinePassed(tight, phaseInstant(tight, "innsending")), false);
  assert.equal(webVotingOpen(tight, phaseInstant(tight, "jury")), true);
  assert.equal(periodClosed(tight, phaseInstant(tight, "kaaring")), true);
});

test("utcToOslo: sommertid og vintertid", () => {
  assert.equal(utcToOslo(osloToUtc("2027-07-01T12:00")), "2027-07-01T12:00");
  assert.equal(utcToOslo(osloToUtc("2027-12-01T08:05")), "2027-12-01T08:05");
});
