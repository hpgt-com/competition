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
  ["/admin/innstillinger", "admin-innstillinger", "Innstillinger"],
  ["/admin/tilgang", "admin-tilgang", "Brukere og tilgang"],
  ["/admin/aar", "admin-aaret", "Sikkerhetskopi og nytt år"],
  ["/admin/logg", "admin-logg", "Logg"],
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
      assert.equal(await page.locator("body").getAttribute("class"), "arr");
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

test("Kåring har storskjerm, fjernkontroll og veien tilbake til oversikten", async () => {
  const context = await env.newContext(ADMIN);
  try {
    const page = await context.newPage();
    await page.goto(`${env.origin}/kontroll`);
    assert.equal(await page.locator('.kmode a[href="/skjerm"]').getAttribute("target"), "_blank");
    assert.equal(await page.locator('.kmode a[href="/fjernkontroll"]').getAttribute("target"), "_blank");
    await page.locator(".kmode a.main").click();
    await page.waitForURL(`${env.origin}/admin`);
    assert.equal((await page.locator("h1").first().textContent()).trim(), "Oversikt");
  } finally {
    await context.close();
  }
});

test("Mobil: menyen nederst, og «Mer» åpner resten", async () => {
  const context = await env.newContext({ ...ADMIN, ...MOBILE });
  try {
    const page = await context.newPage();
    await page.goto(`${env.origin}/admin`);
    assert.ok(await page.locator("#aNav").isVisible());
    assert.ok(!(await page.locator("#aSide").isVisible()));
    await page.locator("#aNav button").click();
    await page.locator('#aMore a[href="/admin/logg"]').click();
    await page.waitForURL(`${env.origin}/admin/logg`);
  } finally {
    await context.close();
  }
});
