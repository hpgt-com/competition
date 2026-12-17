// Medlemslisten (Admin → Medlemsliste, beslutning 0009): opplasting av CSV, automatisk godkjenning av bidrag fra
// medlemmer, merket i Bidrag for de andre, sletting, axe, og at bare administratorer kommer til
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, axe, loginAs, submitSections, cspViolations } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(() => env.close());

const ADMIN = { extraHTTPHeaders: { "x-test-admin": "admin@example.com" } };
const png = (n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: Buffer.alloc(2000, n.length) });

test("bidrag fra medlemmer i listen godkjennes automatisk, de andre venter med merke", async () => {
  // En deltaker som ikke er medlem, sender inn før listen finnes
  const outsider = await (await env.newContext()).newPage();
  await loginAs(env, outsider, "ola@example.com", "Ola Utenfor");
  await submitSections(env, outsider, { foto: { title: "Utenfra", file: png("utenfra") } });

  const admin = await (await env.newContext(ADMIN)).newPage();
  await admin.goto(`${env.origin}/admin/medlemmer`);
  assert.match(await admin.textContent("main"), /Ingen medlemsliste ennå/);
  assert.equal(await admin.locator('#aSide a[href="/admin/mer"][aria-current="page"]').count(), 1, "under «Mer» i menyen");
  const csv = "Fornavn;Etternavn;E-post;Innmeldingsdato\nKari;Medlem;Kari@Example.com;15.03.2019\nPer;Ny;per@example.com;46000\n;;ikke-epost;01.01.2020\n";
  await admin.locator("#mFile").setInputFiles({ name: "medlemmer.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await admin.locator("#mPreview").filter({ hasText: "Fant 2 e-postadresser, 2 med innmeldingsdato" }).waitFor();
  await admin.getByRole("button", { name: "Last opp medlemslisten" }).click();
  await admin.waitForURL(/lastet=2/);
  assert.match(await admin.textContent("main"), /2 medlemmer i listen/);
  assert.deepEqual(await cspViolations(admin), []);
  assert.deepEqual(await axe(env, "/admin/medlemmer", ADMIN), []);

  // Medlemmet sender inn og blir godkjent med en gang
  const member = await (await env.newContext()).newPage();
  await loginAs(env, member, "kari@example.com", "Kari Medlem");
  await submitSections(env, member, { foto: { title: "Medlemsbilde", file: png("medlem") } });
  await member.goto(`${env.origin}/mine`);
  assert.match(await member.textContent("#dMine"), /Medlemsbilde[\s\S]*Godkjent/);

  await admin.goto(`${env.origin}/admin/bidrag?vis=godkjent`);
  assert.match(await admin.locator(".it", { hasText: "Medlemsbilde" }).textContent(), /Medlem: e-posten er i medlemslisten, godkjent automatisk/);
  await admin.goto(`${env.origin}/admin/bidrag`);
  assert.match(await admin.locator(".it", { hasText: "Utenfra" }).textContent(), /Venter på godkjenning[\s\S]*ikke i medlemslisten/);

  // Sletting
  await admin.goto(`${env.origin}/admin/medlemmer`);
  await admin.getByRole("button", { name: "Slett medlemslisten" }).click();
  await admin.waitForURL(/ok=1/);
  assert.match(await admin.textContent("main"), /Ingen medlemsliste ennå/);

  // Andre slipper ikke til
  const stranger = await (await env.newContext({ extraHTTPHeaders: { "x-test-admin": "ukjent@example.com" } })).newPage();
  assert.equal((await stranger.goto(`${env.origin}/admin/medlemmer`)).status(), 403);
  const res = await stranger.request.post(`${env.origin}/api/admin/members`, { headers: { origin: env.origin }, data: { members: [{ email: "x@example.com", joined: "" }] } });
  assert.equal(res.status(), 403);
});
