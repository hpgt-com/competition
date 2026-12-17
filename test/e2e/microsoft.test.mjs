// Innlogging med Microsoft (beslutning 0010). Som google.test.mjs: testen svarer i Microsofts sted med en kode som
// Workeren i testmodus gjør om til påstander. Utstederen må høre til tenanten, og e-posten må være bekreftet: personlig
// konto (tenanten til Microsoft-kontoene) eller xms_edov fra en jobb- eller skolekonto.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, watchErrors, cspViolations } from "./helpers.mjs";

const CLIENT = "00000000-0000-4000-8000-000000000001";
const MSA = "9188040d-6c67-4c5b-b112-36a304b66dad";
const WORK = "11111111-2222-4333-8444-555555555555";
let env;
before(async () => { env = await setup({ microsoft: true }); });
after(() => env.close());

const code = (claims) => `test.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
const claimsFor = (auth, over = {}) => {
  const tid = over.tid ?? MSA;
  return {
    iss: `https://login.microsoftonline.com/${tid}/v2.0`, aud: CLIENT, tid, exp: Math.floor(Date.now() / 1000) + 300,
    nonce: auth.searchParams.get("nonce"), email: "Mia@Outlook.com", name: "Mia Microsoft", ...over,
  };
};

async function viaMicrosoft(context, makeClaims, start = "/logg-inn/microsoft") {
  const res = await context.request.get(env.origin + start, { maxRedirects: 0 });
  assert.equal(res.status(), 303);
  const auth = new URL(res.headers().location);
  assert.equal(auth.origin + auth.pathname, "https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
  const back = new URL(auth.searchParams.get("redirect_uri"));
  back.searchParams.set("state", auth.searchParams.get("state"));
  if (makeClaims === "cancel") back.searchParams.set("error", "access_denied");
  else back.searchParams.set("code", code(makeClaims(auth)));
  return { auth, back: back.toString() };
}

test("Logg inn med Microsoft (personlig konto) gir økt og «Mine bidrag»", async () => {
  const context = await env.newContext();
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(`${env.origin}/delta`);
  const href = await page.getByRole("link", { name: "Fortsett med Microsoft" }).getAttribute("href");
  assert.equal(href, "/logg-inn/microsoft?neste=%2Fmine");
  const { auth, back } = await viaMicrosoft(context, (a) => claimsFor(a), href);
  assert.equal(auth.searchParams.get("client_id"), CLIENT);
  assert.equal(auth.searchParams.get("scope"), "openid email profile");
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  assert.equal(auth.searchParams.get("redirect_uri"), `${env.origin}/logg-inn/microsoft/svar`);
  await page.goto(back);
  await page.waitForURL(`${env.origin}/mine`);
  assert.match(await page.locator("body").textContent(), /mia@outlook\.com/i);
  const cookies = await context.cookies(env.origin);
  assert.ok(cookies.some((c) => c.name === "sid" && c.httpOnly && c.secure), "økten er satt");
  assert.ok(!cookies.some((c) => c.name === "oauth" && c.value), "state er fjernet");
  assert.deepEqual(await cspViolations(page), []);
  assert.deepEqual(errors, []);
  assert.deepEqual(context.blocked, []);
  await context.close();
});

test("jobb- eller skolekonto med bekreftet domene (xms_edov) gir økt", async () => {
  const context = await env.newContext();
  const { back } = await viaMicrosoft(context, (a) => claimsFor(a, { tid: WORK, email: "ola@firma.no", xms_edov: true }));
  const res = await context.request.get(back, { maxRedirects: 0 });
  assert.equal(res.status(), 303);
  assert.ok((await context.cookies(env.origin)).some((c) => c.name === "sid" && c.value));
  await context.close();
});

test("Microsoft-svar som ikke stemmer, gir ingen økt", async () => {
  for (const [label, makeClaims, text] of [
    ["jobbkonto uten bekreftet domene", (a) => claimsFor(a, { tid: WORK, email: "jury@example.com" }), /bekreftet e-postadresse/],
    ["xms_edov usann", (a) => claimsFor(a, { tid: WORK, xms_edov: false }), /bekreftet e-postadresse/],
    ["utsteder fra en annen tenant", (a) => ({ ...claimsFor(a), iss: `https://login.microsoftonline.com/${WORK}/v2.0` }), /bekreftet e-postadresse/],
    ["uten e-post", (a) => claimsFor(a, { email: undefined }), /gikk ikke/],
    ["feil mottaker", (a) => claimsFor(a, { aud: "noen-andre" }), /gikk ikke/],
    ["feil nonce", (a) => claimsFor(a, { nonce: "x" }), /gikk ikke/],
    ["utløpt", (a) => claimsFor(a, { exp: 1000 }), /gikk ikke/],
    ["Google-utsteder", (a) => claimsFor(a, { iss: "https://accounts.google.com", email_verified: true }), /gikk ikke/],
    ["avbrutt", "cancel", /avbrutt/],
  ]) {
    const context = await env.newContext();
    const page = await context.newPage();
    const { back } = await viaMicrosoft(context, makeClaims);
    const res = await page.goto(back);
    assert.equal(res.status(), 400, label);
    assert.match(await page.getByRole("alert").textContent(), text, label);
    assert.ok(!(await context.cookies(env.origin)).some((c) => c.name === "sid" && c.value), `ingen økt: ${label}`);
    await context.close();
  }
});

test("et svar startet hos Google kan ikke brukes hos Microsoft", async () => {
  const context = await env.newContext();
  const res = await context.request.get(`${env.origin}/logg-inn/google`, { maxRedirects: 0 });
  const auth = new URL(res.headers().location);
  const state = auth.searchParams.get("state");
  // Informasjonskapselen gjelder bare /logg-inn/google, så den legges til for hånd for Microsoft-stien
  await context.addCookies([{ name: "oauth", value: state, domain: new URL(env.origin).hostname, path: "/logg-inn/microsoft", secure: true, httpOnly: true }]);
  const back = new URL(`${env.origin}/logg-inn/microsoft/svar`);
  back.searchParams.set("state", state);
  back.searchParams.set("code", code(claimsFor(auth)));
  assert.equal((await context.request.get(back.toString(), { maxRedirects: 0 })).status(), 400);
  await context.close();
});
