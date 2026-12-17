// Kontaktene (Admin → Kontakter): legge til, endre status, slette, logg, axe, og at bare administratorer kommer til
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, axe } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(() => env.close());

const rows = (page) => page.locator("tbody").evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll(".sr").forEach((x) => x.remove()); return c.textContent; });
const as = async (email) => (await env.newContext({ extraHTTPHeaders: { "x-test-admin": email } })).newPage();

test("arrangøren holder oversikt over jury og sponsorer", async () => {
  const admin = await as("admin@example.com");
  await admin.goto(`${env.origin}/admin/kontakter`);
  assert.match(await admin.textContent("main"), /Ingen kontakter ennå/);
  assert.equal(await admin.locator('#aSide a[href="/admin/mer"][aria-current="page"]').count(), 1, "under «Mer» i menyen");

  const add = admin.locator("#aAddContact");
  await add.locator('select[name="kind"]').selectOption("jury");
  await add.locator('input[name="name"]').fill("Harstad Fotoklubb");
  await add.locator('input[name="email"]').fill("post@hafk.no");
  await add.getByRole("button", { name: "Legg til kontakten" }).click();
  await admin.waitForURL(/ok=1/);
  assert.match(await rows(admin), /Harstad Fotoklubb\s*post@hafk\.no\s*Jury\s*Ikke spurt\s*○\s*Ja\s*Nei\s*○\s*–\s*–\s*Endre/);

  // Hakene i tabellen
  await admin.getByRole("button", { name: "Spurt: Harstad Fotoklubb" }).click();
  await admin.waitForURL(/ok=1/);
  assert.equal(await admin.getByRole("button", { name: "Spurt: Harstad Fotoklubb" }).getAttribute("aria-pressed"), "true");
  assert.match(await rows(admin), /Venter på svar\s*✓ \d+\.\d+\./);
  await admin.getByRole("button", { name: "Logo mottatt: Harstad Fotoklubb" }).click();
  await admin.waitForURL(/ok=1/);
  assert.equal(await admin.getByRole("button", { name: "Logo mottatt: Harstad Fotoklubb" }).getAttribute("aria-pressed"), "true");
  await admin.getByRole("button", { name: "Logo mottatt: Harstad Fotoklubb" }).click();
  await admin.waitForURL(/ok=1/);
  assert.equal(await admin.getByRole("button", { name: "Logo mottatt: Harstad Fotoklubb" }).getAttribute("aria-pressed"), "false");

  // Filteret: bare de som har sagt ja, og hakene beholder filteret
  await admin.getByRole("button", { name: "Ja: Harstad Fotoklubb" }).click();
  await admin.waitForURL(/ok=1/);
  await admin.getByRole("navigation", { name: "Status" }).getByRole("link", { name: /^Ja/ }).click();
  await admin.waitForURL(/vis=ja/);
  assert.match(await rows(admin), /Harstad Fotoklubb[\s\S]*✓ Ja \d+\.\d+\./);
  await admin.getByRole("navigation", { name: "Status" }).getByRole("link", { name: /^Nei/ }).click();
  await admin.waitForURL(/vis=nei/);
  assert.match(await admin.textContent("main"), /Ingen kontakter med dette filteret/);
  await admin.goto(`${env.origin}/admin/kontakter`);

  // Endre: skjemaet åpnes for den ene kontakten
  assert.equal(await admin.getByRole("form", { name: "Endre Harstad Fotoklubb" }).count(), 0);
  await admin.getByRole("link", { name: "Endre Harstad Fotoklubb" }).click();
  const card = admin.getByRole("form", { name: "Endre Harstad Fotoklubb" });
  await card.locator('textarea[name="note"]').fill("Frist 15. januar");
  await card.locator('input[name="offer"]').fill("Fotobok til vinneren");
  await card.getByRole("button", { name: "Lagre" }).click();
  await admin.waitForURL(/ok=1/);
  assert.match(await rows(admin), /Bidrar med: Fotobok til vinneren\s*Frist 15\. januar/);
  assert.deepEqual(await axe(env, "/admin/kontakter", { extraHTTPHeaders: { "x-test-admin": "admin@example.com" } }), []);

  // Sortering på en kolonne, og den beholdes når en hake krysses av
  await admin.getByRole("link", { name: "Hvem" }).click();
  await admin.waitForURL(/sort=navn/);
  assert.equal(await admin.locator('th[aria-sort="ascending"] a').textContent(), "Hvem ▾");

  // Et nei flytter kontakten ned i den sammenfoldede listen
  await admin.getByRole("button", { name: "Nei: Harstad Fotoklubb" }).click();
  await admin.waitForURL(/sort=navn.*ok=1|ok=1.*sort=navn/);
  const no = admin.locator("details.cno");
  assert.match(await no.locator("summary").textContent(), /Sagt nei eller ikke svart \(1\)/);
  assert.equal(await admin.locator(".panel > .scroll .ctab").count(), 0, "tabellen over har ingen andre");
  // Nettleseren folder ut listen fordi adressen peker på raden som ble endret. Uten den er listen sammenfoldet.
  assert.equal(await no.getAttribute("open"), "");
  await admin.goto(`${env.origin}/admin/kontakter`);
  assert.equal(await no.getAttribute("open"), null);
  await no.locator("summary").click();
  assert.match(await no.textContent(), /Harstad Fotoklubb[\s\S]*Nei/);
  await no.getByRole("button", { name: "Nei: Harstad Fotoklubb" }).click();
  await admin.waitForURL(/ok=1/);
  assert.equal(await admin.locator("details.cno").count(), 0);

  // Ugyldig e-post avvises
  await admin.locator("details.addc summary").click();
  await add.locator('input[name="name"]').fill("Feil");
  await add.locator('input[name="email"]').fill("ikke-en-adresse@");
  await admin.evaluate(() => document.querySelector('#aAddContact input[name="email"]').setAttribute("type", "text"));
  await add.getByRole("button", { name: "Legg til kontakten" }).click();
  await admin.waitForURL(/feil=/);
  assert.match(decodeURIComponent(admin.url()), /Ugyldig e-postadresse/);

  // Andre slipper ikke til
  const stranger = await as("ukjent@example.com");
  assert.equal((await stranger.goto(`${env.origin}/admin/kontakter`)).status(), 403);
  const res = await stranger.context().request.post(`${env.origin}/admin/kontakter`, { form: { kind: "jury", status: "planlagt", name: "X" }, headers: { origin: env.origin }, maxRedirects: 0 });
  assert.equal(res.status(), 403);
  const anon = await (await env.newContext()).newPage();
  assert.notEqual((await anon.goto(`${env.origin}/admin/kontakter`)).status(), 200);

  // Slett, og alt står i loggen
  await admin.goto(`${env.origin}/admin/kontakter`);
  await admin.getByRole("link", { name: "Endre Harstad Fotoklubb" }).click();
  await admin.getByRole("button", { name: "Slett Harstad Fotoklubb" }).click();
  await admin.waitForURL(/ok=1/);
  assert.match(await admin.textContent("main"), /Ingen kontakter ennå/);
  await admin.goto(`${env.origin}/admin/logg`);
  const log = await admin.textContent("main");
  for (const a of ["La til kontakt", "Endret kontakt", "Slettet kontakt"]) assert.match(log, new RegExp(a));
});
