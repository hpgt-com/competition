// Innlogging med Google. Nettleseren sendes til Google, og testen svarer i Googles sted med en kode som Workeren i
// testmodus gjør om til påstander (src/worker/oauth.js). Resten er ekte: state i informasjonskapsel og D1, nonce,
// utløp, mottaker og at e-posten er bekreftet.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, watchErrors, cspViolations } from "./helpers.mjs";

const CLIENT = "test-client.apps.googleusercontent.com";
let env;
before(async () => { env = await setup(); });
after(() => env.close());

const code = (claims) => `test.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
const claimsFor = (auth, over = {}) => ({
  iss: "https://accounts.google.com", aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 300,
  nonce: auth.searchParams.get("nonce"), email: "Gunn@Example.com", email_verified: true, name: "Gunn Google", ...over,
});

// Starter innloggingen uten å følge videresendingen (Playwright fanger ikke opp videresendte navigeringer, så
// nettleseren ville ellers gått til den ekte Google). Gir adressen hos Google og svaret Google ville sendt tilbake.
async function viaGoogle(context, makeClaims, start = "/logg-inn/google") {
  const res = await context.request.get(env.origin + start, { maxRedirects: 0 });
  assert.equal(res.status(), 303);
  const auth = new URL(res.headers().location);
  assert.equal(auth.origin + auth.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  const back = new URL(auth.searchParams.get("redirect_uri"));
  back.searchParams.set("state", auth.searchParams.get("state"));
  if (makeClaims === "cancel") back.searchParams.set("error", "access_denied");
  else back.searchParams.set("code", code(makeClaims(auth)));
  return { auth, back: back.toString() };
}

test("Logg inn med Google gir økt og «Mine bidrag»", async () => {
  const context = await env.newContext();
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(`${env.origin}/delta`);
  const href = await page.getByRole("link", { name: "Fortsett med Google" }).getAttribute("href");
  assert.equal(href, "/logg-inn/google?neste=%2Fmine");
  const { auth, back } = await viaGoogle(context, (a) => claimsFor(a), href);
  assert.equal(auth.searchParams.get("client_id"), CLIENT);
  assert.equal(auth.searchParams.get("scope"), "openid email profile");
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  assert.match(auth.searchParams.get("code_challenge"), /^[A-Za-z0-9_-]{43}$/);
  assert.equal(auth.searchParams.get("redirect_uri"), `${env.origin}/logg-inn/google/svar`);
  await page.goto(back);
  await page.waitForURL(`${env.origin}/mine`);
  const cookies = await context.cookies(env.origin);
  assert.ok(cookies.some((c) => c.name === "sid" && c.httpOnly && c.secure), "økten er satt");
  assert.ok(!cookies.some((c) => c.name === "oauth" && c.value), "state er fjernet");
  assert.deepEqual(await cspViolations(page), []);
  assert.deepEqual(errors, []);
  assert.deepEqual(context.blocked, []);
  await context.close();
});

test("svar som ikke stemmer, gir ingen økt", async () => {
  for (const [label, makeClaims] of [
    ["feil mottaker", (a) => claimsFor(a, { aud: "noen-andre" })],
    ["feil nonce", (a) => claimsFor(a, { nonce: "x" })],
    ["e-post ikke bekreftet", (a) => claimsFor(a, { email_verified: false })],
    ["utløpt", (a) => claimsFor(a, { exp: 1000 })],
    ["feil utsteder", (a) => claimsFor(a, { iss: "https://evil.example" })],
    ["avbrutt", "cancel"],
  ]) {
    const context = await env.newContext();
    const page = await context.newPage();
    const { back } = await viaGoogle(context, makeClaims);
    const res = await page.goto(back);
    assert.equal(res.status(), 400, label);
    assert.match(await page.getByRole("alert").textContent(), makeClaims === "cancel" ? /avbrutt/ : /gikk ikke/, label);
    assert.ok(!(await context.cookies(env.origin)).some((c) => c.name === "sid" && c.value), `ingen økt: ${label}`);
    await context.close();
  }
});

test("svaret må komme til samme nettleser, og bare én gang", async () => {
  const context = await env.newContext();
  const { back } = await viaGoogle(context, (a) => claimsFor(a));
  // En annen nettleser (uten informasjonskapselen) kan ikke bruke svaret
  const other = await env.newContext();
  assert.equal((await other.request.get(back, { maxRedirects: 0 })).status(), 400);
  await other.close();
  // Riktig nettleser kan, men bare én gang
  assert.equal((await context.request.get(back, { maxRedirects: 0 })).status(), 303);
  const page = await context.newPage();
  await viaGoogle(context, (a) => claimsFor(a));
  assert.equal((await context.request.get(back, { maxRedirects: 0 })).status(), 400, "samme svar en gang til");
  await page.close();
  await context.close();
});
