// Arrangørsidene: menyen til venstre (og nederst på mobil) på alle sidene i Admin og på Kåring, med riktig side
// markert, uten skriptfeil og CSP-brudd, og med axe (WCAG 2.2 AA). Oversikten på /admin og veien tilbake fra Kåring.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, watchErrors, cspViolations, axe, DESKTOP, MOBILE } from "./helpers.mjs";

const ADMIN = { extraHTTPHeaders: { "x-test-admin": "admin@example.com" } };
const PAGES = [
  ["/admin", "admin", "Oversikt"],
  ["/admin/bidrag", "admin-bidrag", "Bidrag"],
  ["/admin/jury", "admin-jury", "Jury"],
  ["/admin/publiser", "admin-publiser", "Publiser på hpgt.com"],
  ["/admin/mer", "admin-mer", "Mer"],
  // Sidene under «Mer» markerer «Mer» i menyen, som i den klikkbare prototypen
  ["/admin/innstillinger", "admin-mer", "Innstillinger"],
  ["/admin/premier", "admin-mer", "Premier"],
  ["/admin/tilgang", "admin-mer", "Brukere og tilgang"],
  ["/admin/aar", "admin-mer", "Sikkerhetskopi og nytt år"],
  ["/admin/logg", "admin-mer", "Logg"],
  ["/kontroll", "kontroll", "Kåring"],
];

let env;
before(async () => { env = await setup(); });
after(() => env.close());

for (const [path, key, heading] of PAGES) {
  test(`${path}: menyen med riktig side markert, uten feil og CSP-brudd`, async () => {
    const context = await env.newContext(ADMIN);
    try {
      const page = await context.newPage();
      const errors = watchErrors(page);
      const res = await page.goto(env.origin + path, { waitUntil: "load" });
      assert.equal(res.status(), 200);
      assert.equal((await page.locator("h1").first().textContent()).trim(), heading);
      assert.equal(await page.locator("body").getAttribute("class"), "adm-body");
      assert.equal(await page.locator(`#aSide a[aria-current="page"]`).getAttribute("data-a"), key);
      assert.equal(await page.locator(".nav").count(), 0, "lenkene for publikum står ikke på arrangørsidene");
      assert.deepEqual(await cspViolations(page), []);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

for (const path of ["/admin", "/admin/tilgang", "/kontroll"]) {
  for (const [device, options] of [["skrivebord", DESKTOP], ["mobil", MOBILE]]) {
    for (const colorScheme of ["light", "dark"]) {
      test(`${path}: axe på ${device} i ${colorScheme === "light" ? "lys" : "mørk"} visning`, async () => {
        assert.deepEqual(await axe(env, path, { ...options, ...ADMIN, colorScheme }), []);
      });
    }
  }
}

test("Kåring har storskjerm, fjernkontroll og menyen tilbake til oversikten", async () => {
  const context = await env.newContext(ADMIN);
  try {
    const page = await context.newPage();
    await page.goto(`${env.origin}/kontroll`);
    assert.equal(await page.locator('.kmode a[href="/skjerm"]').getAttribute("target"), "_blank");
    assert.equal(await page.locator('.kmode a[href="/fjernkontroll"]').getAttribute("target"), "_blank");
    await page.locator('#aSide .it[href="/admin"]').click();
    await page.waitForURL(`${env.origin}/admin`);
    assert.equal((await page.locator("h1").first().textContent()).trim(), "Oversikt");
  } finally {
    await context.close();
  }
});

test("Mobil: menyen nederst, og «Mer» viser resten", async () => {
  const context = await env.newContext({ ...ADMIN, ...MOBILE });
  try {
    const page = await context.newPage();
    await page.goto(`${env.origin}/admin`);
    const nav = await page.locator("#aSide").boundingBox();
    assert.ok(nav.y + nav.height >= MOBILE.viewport.height - 2, "menyen står nederst");
    await page.locator('#aSide a[href="/admin/mer"]').click();
    await page.waitForURL(`${env.origin}/admin/mer`);
    await page.locator('.mer a[href="/admin/logg"]').click();
    await page.waitForURL(`${env.origin}/admin/logg`);
  } finally {
    await context.close();
  }
});
