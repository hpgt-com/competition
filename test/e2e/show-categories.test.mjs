// Kåringen gjennom flere kategorier etter hverandre: «Klargjør for visning» klargjør alle kategoriene i kåringen, og når
// pallen er ferdig, går Neste videre til neste kategori som er med, uten fanene i Kåring.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, watchErrors } from "./helpers.mjs";

let env;
before(async () => { env = await setup({ sample: true }); });
after(() => env.close());

test("bare foto og reels er med: Neste går fra pallen i foto rett til reels, og stopper etter reels", async () => {
  const ctx = await env.newContext({ extraHTTPHeaders: { "x-test-admin": "admin@example.com" } });
  const cmd = async (action, args = {}) => (await ctx.request.post(`${env.origin}/api/show`, { headers: { origin: env.origin }, data: { action, ...args } })).json();
  assert.match((await cmd("include", { cats: [] })).error, /Minst én kategori/);
  const control = await ctx.newPage();
  const errors = watchErrors(control);
  await control.goto(`${env.origin}/kontroll`);
  await control.locator("#cStat", { hasText: "Status:" }).waitFor();
  // Film tas ut av kåringen i Kåring
  await control.locator('#cInclude input[data-cat="film"]').uncheck();
  await control.locator("#cReady li", { hasText: "Film" }).waitFor({ state: "detached" });
  await control.getByRole("button", { name: "Klargjør for visning" }).click();
  await control.locator("#cReady li", { hasText: "Reels: 6 bidrag" }).waitFor();
  assert.equal(await control.locator('#cInclude input[data-cat="foto"]').isChecked(), true);
  assert.equal(await control.locator('#cInclude input[data-cat="film"]').isChecked(), false);

  const label = () => control.textContent("#cNext");
  const runToEnd = async () => {
    for (let i = 0; i < 80; i++) {
      const l = await label();
      if (/^(Videre til neste kategori|Kåringen er ferdig)/.test(l)) return l;
      assert.equal((await cmd("next")).ok, true, l);
      await control.waitForFunction((before) => document.getElementById("cNext").textContent !== before, l);
    }
    throw new Error("Kom ikke til slutten");
  };
  assert.equal(await runToEnd(), "Videre til neste kategori: Reels");
  await control.locator("#cNext").click();
  await control.locator("#cTabs button.on", { hasText: "Reels" }).waitFor();
  assert.equal(await label(), "Vis bidrag 1 av 6");
  assert.equal(await runToEnd(), "Kåringen er ferdig");
  assert.equal(await control.locator("#cNext").isDisabled(), true);
  assert.match((await cmd("next")).error ?? "", /Alle kategoriene i kåringen er kåret/);

  await control.goto(`${env.origin}/admin/logg`);
  const log = await control.textContent("main");
  assert.match(log, /Kategoriene i kåringen: Foto, Reels/);
  assert.match(log, /Gikk videre til Reels/);
  assert.doesNotMatch(log, /Klargjorde Film/);
  assert.deepEqual(errors, []);
});
