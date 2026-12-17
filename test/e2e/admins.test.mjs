// Administratorene (beslutning 0008): eierne i ADMIN_OWNERS (test/e2e/server.mjs) legger til en registrert deltaker
// som administrator, administratoren kommer inn, men kan ikke endre administratorene, og en ukjent adresse slipper
// ikke inn. Når eieren fjerner administratoren, er tilgangen borte med en gang. Alt står i loggen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, loginAs } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(() => env.close());

const as = async (email) => (await env.newContext({ extraHTTPHeaders: { "x-test-admin": email } })).newPage();
const post = async (page, path, form) => {
  const res = await page.context().request.post(env.origin + path, { form, headers: { origin: env.origin }, maxRedirects: 0 });
  return { status: res.status(), location: res.headers().location ?? "" };
};

test("eieren gjør en deltaker til administrator og fjerner henne igjen", async () => {
  // Kari er registrert som deltaker
  const kariUser = await (await env.newContext()).newPage();
  await loginAs(env, kariUser, "kari@example.com", "Kari");

  // En ukjent adresse kommer gjennom Access, men ikke inn i admin
  const stranger = await as("ukjent@example.com");
  const res = await stranger.goto(`${env.origin}/admin`);
  assert.equal(res.status(), 403);
  assert.match(await stranger.textContent("main"), /ukjent@example\.com er ikke administrator/);
  assert.equal((await post(stranger, "/admin/jury", { name: "X", email: "x@example.com", share_foto: "100", share_film: "0", share_reels: "0" })).status, 403);

  // Eieren ser eierne og legger til Kari fra listen over registrerte brukere
  const owner = await as("admin@example.com");
  await owner.goto(`${env.origin}/admin/tilgang`);
  assert.match(await owner.textContent("main"), /admin@example\.com\s*Eier/);
  await owner.locator('select[name="user"]').selectOption("kari@example.com");
  await owner.getByRole("button", { name: "Gi tilgang" }).click();
  await owner.waitForURL(/ok=1/);
  assert.match(await owner.textContent("main"), /kari@example\.com\s*Lagt til \d+\. [a-z]+\.? av admin@example\.com\s*Administrator\s*Bidrag/);

  // Kari kommer inn, men kan ikke endre administratorene
  const kari = await as("kari@example.com");
  assert.equal((await kari.goto(`${env.origin}/admin`)).status(), 200);
  await kari.goto(`${env.origin}/admin/tilgang`);
  assert.match(await kari.textContent("main"), /Du er administrator\. Be en av eierne/);
  assert.equal(await kari.locator("#aAddAdmin").count(), 0);
  assert.match((await post(kari, "/admin/tilgang", { email: "ole@example.com" })).location, /feil=Bare%20eierne/);
  assert.match((await post(kari, "/admin/tilgang/fjern", { email: "kari@example.com" })).location, /feil=Bare%20eierne/);

  // En annen adresse kan skrives inn, og ugyldige avvises
  assert.match((await post(owner, "/admin/tilgang", { email: "ikke en adresse" })).location, /feil=Skriv%20en%20gyldig/);
  assert.match((await post(owner, "/admin/tilgang", { email: "Ole@Example.com" })).location, /ok=1/);

  // Eieren fjerner Kari, og tilgangen er borte med en gang
  await owner.goto(`${env.origin}/admin/tilgang`);
  await owner.locator("li.accr", { hasText: "kari@example.com" }).getByText("Endre", { exact: true }).click();
  await owner.getByRole("button", { name: "Fjern kari@example.com som administrator" }).click();
  await owner.waitForURL(/ok=1/);
  assert.equal((await kari.goto(`${env.origin}/admin`)).status(), 403);

  await owner.goto(`${env.origin}/admin/logg`);
  const log = await owner.textContent("main");
  assert.match(log, /admin@example\.com\s*La til administrator\s*kari@example\.com/);
  assert.match(log, /admin@example\.com\s*Fjernet administrator\s*kari@example\.com/);
});

test("en godkjenner ser bare bidragene, og eieren kan endre delene", async () => {
  const owner = await as("admin@example.com");
  assert.match((await post(owner, "/admin/tilgang", { email: "leder@example.com", preset: "Godkjenner" })).location, /ok=1/);

  // Godkjenneren kommer rett til bidragene og ser bare dem i menyen
  const leder = await as("leder@example.com");
  await leder.goto(`${env.origin}/admin`);
  assert.match(leder.url(), /\/admin\/bidrag$/);
  assert.deepEqual(await leder.locator("#aSide .it").evaluateAll((els) => els.map((e) => e.getAttribute("href"))), ["/admin/bidrag"]);
  assert.match(await leder.textContent("main"), /Sjekk at innsenderen er medlem i KlubbAdmin/);

  // Resten av admin er stengt, også når adressen skrives inn eller skjemaene sendes direkte
  for (const path of ["/admin/jury", "/kontroll", "/admin/innstillinger", "/admin/tilgang", "/admin/logg", "/admin/mer", "/admin/publiser"]) {
    const res = await leder.goto(`${env.origin}${path}`);
    assert.equal(res.status(), 403, path);
  }
  assert.match(await leder.textContent("main"), /har ikke tilgang til denne delen/);
  assert.equal((await post(leder, "/admin/jury", { name: "X", email: "x@example.com", share_foto: "100", share_film: "0", share_reels: "0" })).status, 403);
  assert.equal((await post(leder, "/admin/tilgang/deler", { email: "leder@example.com", preset: "Administrator" })).status, 403);

  // Eieren ser rollen og beskrivelsen, og gir Kåring i tillegg
  await owner.goto(`${env.origin}/admin/tilgang`);
  const card = owner.locator("li.accr", { hasText: "leder@example.com" });
  assert.match(await card.textContent(), /Godkjenner\s*Bidrag/);
  assert.equal(await card.locator('input[name="areas"][value="karing"]').isVisible(), false, "delene er foldet inn");
  await card.getByText("Endre", { exact: true }).click();
  await card.locator('input[name="areas"][value="karing"]').check();
  await card.getByRole("button", { name: "Lagre delene" }).click();
  await owner.waitForURL(/ok=1/);
  assert.equal((await leder.goto(`${env.origin}/kontroll`)).status(), 200);

  await owner.goto(`${env.origin}/admin/logg`);
  const log = await owner.textContent("main");
  assert.match(log, /La til administrator\s*leder@example\.com/);
  assert.match(log, /Endret tilgang\s*leder@example\.com/);
});

test("menyen i admin blir stående når siden rulles: til venstre på PC og nettbrett, nederst på mobil", async () => {
  for (const [w, h] of [[1440, 900], [820, 1180], [390, 844]]) {
    const page = await (await env.newContext({ extraHTTPHeaders: { "x-test-admin": "admin@example.com" }, viewport: { width: w, height: h } })).newPage();
    await page.goto(`${env.origin}/admin/innstillinger`);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const [top, bottom, scrolled] = await page.locator(".anav").evaluate((e) => { const b = e.getBoundingClientRect(); return [b.top, b.bottom, scrollY]; });
    assert.ok(scrolled > 200, `${w}: siden ruller`);
    if (w >= 700) assert.equal(Math.round(top), 0, `${w}: menyen står øverst`);
    assert.equal(Math.round(bottom), h, `${w}: menyen når bunnen av vinduet`);
    await page.context().close();
  }
});
