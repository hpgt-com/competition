// Testfasen i testmiljøet: Admin → Innstillinger setter appen midt i en fase, så hele kjeden kan prøves uten å endre
// datoene. Ende-til-ende-testene har testmodus, som testmiljøet, så skjemaet finnes her.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, axe } from "./helpers.mjs";

let env;
before(async () => { env = await setup({ sample: true }); });
after(() => env.close());

const ADMIN = { "x-test-admin": "admin@example.com" };
const get = async (path, headers = {}) => (await fetch(env.origin + path, { headers })).text();
const setPhase = (phase) => fetch(`${env.origin}/admin/testfase`, {
  method: "POST", redirect: "manual",
  headers: { ...ADMIN, origin: env.origin, "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ phase }),
});

test("testfasen styrer innsending, internettstemming og juryen, og vises for arrangøren", async () => {
  // Eksempeldataene har datoer i 2027: før fristen, og internettstemmingen har ikke åpnet
  assert.match(await get("/stem-nett"), /Internettstemmingen åpner 22\. oktober 2027/);

  const r = await setPhase("jury");
  assert.equal(r.status, 303);
  assert.match(await get("/stem-nett"), /Åpen til 20\. november 2027/);
  const overview = await get("/admin", ADMIN);
  assert.match(overview, /id="aTestBanner"[^>]*>Testfase: Juryene vurderer, og internettstemmingen er åpen\. Appen later som det er \d+\. november 2027/);
  assert.match(await get("/delta"), /Fristen gikk ut 15\. oktober 2027 kl\. 18:00/);

  await setPhase("kaaring");
  assert.match(await get("/stem-nett"), /Internettstemmingen stengte 20\. november 2027/);

  assert.equal((await setPhase("ukjent")).status, 400);

  await setPhase("");
  assert.match(await get("/stem-nett"), /Internettstemmingen åpner 22\. oktober 2027/);
  assert.doesNotMatch(await get("/admin", ADMIN), /aTestBanner/);

  const log = await get("/admin/logg", ADMIN);
  assert.match(log, /Testfase: Kåringen/);
  assert.match(log, /Testfase: Ekte dato/);
});

test("skjemaet for testfasen i Innstillinger er tilgjengelig", async () => {
  const page = await (await env.newContext({ extraHTTPHeaders: ADMIN })).newPage();
  await page.goto(`${env.origin}/admin/innstillinger`);
  await page.getByLabel("Fase").selectOption("innsending");
  await page.getByRole("button", { name: "Bruk fasen" }).click();
  await page.waitForURL(/ok=1/);
  await page.locator("#aTestPhase", { hasText: "Appen later nå som det er 14. oktober 2027 kl. 18:00" }).waitFor();
  assert.deepEqual(await axe(env, "/admin/innstillinger", { extraHTTPHeaders: ADMIN }), []);
  await setPhase("");
});
