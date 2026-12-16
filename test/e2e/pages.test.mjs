// Sidene i en ekte nettleser: lastes uten skriptfeil og CSP-brudd, axe (WCAG 2.2 AA) i lys og mørk visning på mobil og
// skrivebord, 320 px uten vannrett rulling, og tastatur (accessibility-ux.md).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, watchErrors, cspViolations, axe, DESKTOP, MOBILE, NARROW } from "./helpers.mjs";

const PAGES = [
  { path: "/", status: 200, heading: "Foto- og videokonkurransen 2027" },
  { path: "/regler", status: 200, heading: "Regler for Foto- og videokonkurransen 2027" },
  { path: "/personvern", status: 200, heading: "Personvernerklæring" },
  { path: "/meld-fra", status: 200, heading: "Meld fra" },
  { path: "/finnes-ikke", status: 404, heading: "Fant ikke siden" },
];

let env;
before(async () => { env = await setup(); });
after(() => env.close());

for (const { path, status, heading } of PAGES) {
  test(`${path} lastes uten feil og CSP-brudd`, async () => {
    const context = await env.newContext();
    try {
      const page = await context.newPage();
      const errors = watchErrors(page, status === 404 ? [path] : []);
      const res = await page.goto(env.origin + path, { waitUntil: "load" });
      assert.equal(res.status(), status);
      assert.equal(await page.locator("h1").textContent(), heading);
      assert.equal(await page.locator("html").getAttribute("lang"), "nb");
      assert.deepEqual(await cspViolations(page), []);
      assert.deepEqual(errors, []);
      assert.deepEqual(context.blocked, [], "ingen forespørsler til andre verter");
    } finally {
      await context.close();
    }
  });

  for (const [device, options] of [["skrivebord", DESKTOP], ["mobil", MOBILE]]) {
    for (const colorScheme of ["light", "dark"]) {
      test(`${path}: axe på ${device} i ${colorScheme === "light" ? "lys" : "mørk"} visning`, async () => {
        assert.deepEqual(await axe(env, path, { ...options, colorScheme }), []);
      });
    }
  }

  test(`${path}: ingen vannrett rulling på 320 px`, async () => {
    const context = await env.newContext(NARROW);
    try {
      const page = await context.newPage();
      await page.goto(env.origin + path, { waitUntil: "load" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `rulling på ${overflow} px`);
    } finally {
      await context.close();
    }
  });
}

test("hopp til innholdet er første tabulatorstopp og synlig med fokus", async () => {
  const context = await env.newContext();
  try {
    const page = await context.newPage();
    await page.goto(env.origin + "/", { waitUntil: "load" });
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    assert.equal(await focused.textContent(), "Gå til innholdet");
    assert.ok((await focused.boundingBox()).y >= 0, "lenken er synlig når den har fokus");
    await page.keyboard.press("Enter");
    // Hoppet til #main skjer etter tastetrykket: vent på adressen i stedet for å lese den med en gang
    await page.waitForURL(/#main$/);
  } finally {
    await context.close();
  }
});

test("siden virker uten JavaScript", async () => {
  const context = await env.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(env.origin + "/", { waitUntil: "load" });
    assert.equal(await page.locator("h1").textContent(), "Foto- og videokonkurransen 2027");
  } finally {
    await context.close();
  }
});
