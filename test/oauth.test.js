// Hvilke e-postadresser fra Google og Microsoft som godtas (src/worker/oauth.js), og knappene på sidene for innlogging
import { test } from "node:test";
import assert from "node:assert/strict";
import { PROVIDERS, providerEnabled } from "../src/worker/oauth.js";
import { renderLogin } from "../src/pages/participant.js";
import { renderWebVote } from "../src/pages/webvote.js";
import { DEFAULT_SETTINGS } from "../src/settings.js";

const MSA = "9188040d-6c67-4c5b-b112-36a304b66dad";
const WORK = "11111111-2222-4333-8444-555555555555";
const ms = (tid, over = {}) => ({ tid, iss: `https://login.microsoftonline.com/${tid}/v2.0`, ...over });

test("Microsoft: personlig konto, eller jobbkonto med bekreftet domene", () => {
  const ok = PROVIDERS.microsoft.emailOk;
  assert.equal(ok(ms(MSA)), true);
  assert.equal(ok(ms(WORK, { xms_edov: true })), true);
  assert.equal(ok(ms(WORK, { xms_edov: "1" })), true);
  assert.equal(ok(ms(WORK)), false, "jobbkonto uten xms_edov");
  assert.equal(ok(ms(WORK, { xms_edov: false })), false);
  assert.equal(ok({ ...ms(MSA), iss: `https://login.microsoftonline.com/${WORK}/v2.0` }), false, "utsteder fra en annen tenant");
  assert.equal(ok({ ...ms(MSA), iss: "https://login.microsoftonline.com/common/v2.0" }), false);
  assert.equal(ok({ iss: "https://login.microsoftonline.com/x/v2.0", tid: "x", xms_edov: true }), false, "ugyldig tenant");
});

test("Google: bare bekreftet e-post fra Google", () => {
  const ok = PROVIDERS.google.emailOk;
  assert.equal(ok({ iss: "https://accounts.google.com", email_verified: true }), true);
  assert.equal(ok({ iss: "https://accounts.google.com", email_verified: false }), false);
  assert.equal(ok({ iss: `https://login.microsoftonline.com/${MSA}/v2.0`, email_verified: true }), false);
});

test("Microsoft er av uten klient-ID og hemmelighet", () => {
  const req = new Request("https://konkurranse.hpgt.com/delta");
  assert.equal(providerEnabled("microsoft", {}, req), false);
  assert.equal(providerEnabled("microsoft", { MICROSOFT_CLIENT_ID: "id" }, req), false);
  assert.equal(providerEnabled("microsoft", { MICROSOFT_CLIENT_ID: "id", MICROSOFT_CLIENT_SECRET: "s" }, req), true);
  assert.equal(providerEnabled("apple", { MICROSOFT_CLIENT_ID: "id", MICROSOFT_CLIENT_SECRET: "s" }, req), false);
});

test("knappen «Fortsett med Microsoft» vises bare når den er slått på", () => {
  const opts = { sitekey: "", testToken: "t", next: "/mine" };
  assert.doesNotMatch(String(renderLogin(DEFAULT_SETTINGS, { ...opts, google: true })), /microsoft/i);
  const on = String(renderLogin(DEFAULT_SETTINGS, { ...opts, google: true, microsoft: true }));
  assert.match(on, /<a class="btn big full" id="dMicrosoft" href="\/logg-inn\/microsoft\?neste=%2Fmine"><img class="idp" src="\/assets\/idp\/microsoft.svg" alt="" width="28" height="28">Fortsett med Microsoft<\/a>/);
  assert.match(on, /<button type="submit" class="btn full" id="dLink">/);
  const alone = String(renderLogin(DEFAULT_SETTINGS, { ...opts, microsoft: true }));
  assert.match(alone, /class="btn big full main" id="dMicrosoft"/);
  const vote = String(renderWebVote({ settings: DEFAULT_SETTINGS, user: null, category: "foto", entries: [], votes: {}, phase: "open", msg: null, google: true, microsoft: true }));
  assert.match(vote, /href="\/logg-inn\/microsoft\?neste=%2Fstem-nett"><img class="idp" src="\/assets\/idp\/microsoft.svg"[^>]*>Fortsett med Microsoft/);
});
