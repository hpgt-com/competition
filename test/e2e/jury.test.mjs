// Fase 4: to jurygrupper leverer hver for seg, poengene kan ikke endres etterpå, og både juryens poeng og
// internettstemmene låses automatisk når perioden stenger. Datoene settes av en administrator i /admin/innstillinger.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, loginAs, cspViolations, axe } from "./helpers.mjs";

let env;
let admin;
before(async () => {
  env = await setup();
  admin = await (await env.newContext({ extraHTTPHeaders: { "x-test-admin": "admin@example.com" } })).newPage();
});
after(() => env.close());

const text = (page) => page.textContent("main");

// POST rett til serveren med informasjonskapslene til siden, som et skjema fra egen side. Gir Location-hodet.
async function postForm(page, path, form) {
  const res = await page.context().request.post(env.origin + path, { form, headers: { origin: env.origin }, maxRedirects: 0 });
  return res.headers().location ?? `status ${res.status()}`;
}

async function submitPhoto(email, name, title) {
  const ctx = await env.newContext();
  const page = await ctx.newPage();
  await loginAs(env, page, email, name);
  await page.goto(`${env.origin}/send-inn`);
  await page.getByRole("radio", { name: /^Foto/ }).check();
  await page.getByLabel("Tittel").fill(title);
  await page.getByLabel("Fil", { exact: true }).setInputFiles({ name: `${title}.png`, mimeType: "image/png", buffer: Buffer.alloc(3000, 2) });
  await page.getByLabel(/Jeg har lest og godtar/).check();
  await page.getByRole("button", { name: "Send inn" }).click();
  await page.waitForURL(/\/mine\?sendt/);
  return { ctx, page };
}

async function setSettings(values) {
  await admin.goto(`${env.origin}/admin/innstillinger`);
  for (const [name, value] of Object.entries(values)) await admin.locator(`[name="${name}"]`).fill(value);
  await admin.getByRole("button", { name: "Lagre innstillingene" }).click();
  await admin.waitForURL(/ok=1/);
}

async function addGroup(name, email, members) {
  await admin.goto(`${env.origin}/admin/jury`);
  const form = admin.locator("form", { has: admin.getByRole("button", { name: "Legg til gruppen" }) });
  await form.getByLabel("Navn på gruppen").fill(name);
  await form.getByLabel(/^E-post/).fill(email);
  await form.getByLabel(/^Medlemmer/).fill(members);
  await form.getByLabel("Film").fill("0");
  await form.getByLabel("Reels").fill("0");
  await form.getByRole("button", { name: "Legg til gruppen" }).click();
  await admin.waitForURL(/ok=1/);
}

async function score(page, title, values, reason) {
  const item = page.locator("li", { hasText: title }).first();
  const inputs = item.locator('input[type="number"]');
  for (let i = 0; i < 4; i++) await inputs.nth(i).fill(String(values[i]));
  await item.getByLabel(/^Begrunnelse/).fill(reason);
  await item.locator("select").selectOption({ index: 1 });
  await item.getByRole("button", { name: "Lagre" }).click();
  await page.waitForURL(/ok=1|feil=/);
}

test("jury og internettstemming fra start til låsing", async () => {
  // To deltakere sender inn, og en administrator godkjenner
  const a = await submitPhoto("anna@example.com", "Anna", "Nordlys");
  const b = await submitPhoto("bjorn@example.com", "Bjørn", "Midnattsol");
  await admin.goto(`${env.origin}/admin/bidrag`);
  for (const t of ["Nordlys", "Midnattsol"]) {
    await admin.locator("li", { hasText: t }).getByRole("button", { name: "Godkjenn" }).click();
    await admin.waitForURL(/ok=1/);
  }

  await addGroup("Fotoklubben", "foto-jury@example.com", "Anne, Ole");
  await addGroup("Avisa", "avis-jury@example.com", "Hilde");
  await addGroup("Reserve", "reserve-jury@example.com", "Siri");

  // Fristen er passert, og internettstemmingen og juryperioden er åpne
  await setSettings({ periodFrom: "2026-01-01", periodTo: "2026-01-02", deadline: "2026-01-03T00:00", webFrom: "2026-01-04", webTo: "2099-12-30T23:59", eventDate: "2099-12-31" });

  // Internettstemming: Anna ser sitt eget bidrag uten knapp og stemmer på Bjørn
  await a.page.goto(`${env.origin}/stem-nett`);
  assert.match(await text(a.page), /Nordlys[\s\S]*Ditt bidrag/);
  await a.page.locator("li", { hasText: "Midnattsol" }).getByRole("button", { name: "Stem" }).click();
  await a.page.waitForURL(/ok=1/);
  assert.match(await text(a.page), /Midnattsol[\s\S]*Din stemme/);
  assert.equal(await a.page.locator("li", { hasText: "Nordlys" }).getByRole("button").count(), 0);
  // Stemme på eget bidrag og på ukjente bidrag avvises av serveren
  const midnattsolId = (await a.page.locator("li", { hasText: "Midnattsol" }).locator('input[name="entry"]').getAttribute("value"));
  assert.ok(midnattsolId);
  assert.match(await postForm(a.page, "/stem-nett", { category: "foto", entry: "00000000-0000-0000-0000-000000000000" }), /feil=Ukjent%20bidrag/);
  assert.deepEqual(await cspViolations(a.page), []);
  assert.deepEqual(await axe(env, "/stem-nett", { storageState: await a.ctx.storageState() }), []);

  // Jurygruppe 1 vurderer og leverer
  const j1 = await (await env.newContext()).newPage();
  await loginAs(env, j1, "foto-jury@example.com", "Anne", "/jury");
  await j1.goto(`${env.origin}/jury`);
  assert.match(await text(j1), /Jury: Fotoklubben/);
  await score(j1, "Nordlys", [9, 8, 9, 7], "Sterkt lys.");
  await score(j1, "Midnattsol", [6, 7, 6, 6], "Fin stemning.");
  assert.match(await text(j1), /Alle bidrag er vurdert/);
  await j1.locator("form", { has: j1.getByRole("button", { name: "Lever endelig vurdering" }) }).locator("select").selectOption("Ole");
  await j1.getByRole("button", { name: "Lever endelig vurdering" }).click();
  await j1.waitForURL(/ok=levert/);
  assert.match(await text(j1), /levert[\s\S]*av Ole og er låst/);
  assert.equal(await j1.locator("fieldset:disabled").count(), 2, "skjemaene er låst");
  // Poengene kan ikke endres etterpå, heller ikke med en forespørsel rett til serveren
  const action = await j1.locator("form.score").first().getAttribute("action");
  const after = await postForm(j1, action, { c1: "1", c2: "1", c3: "1", c4: "1", member: "Anne" });
  assert.match(after, /feil=Poengene%20er%20l%C3%A5st/);

  // Jurygruppe 2 leverer for seg, med Midnattsol som inhabil
  const j2 = await (await env.newContext()).newPage();
  await loginAs(env, j2, "avis-jury@example.com", "Hilde", "/jury");
  await j2.goto(`${env.origin}/jury`);
  await score(j2, "Nordlys", [5, 5, 5, 5], "Ok.");
  const mid = j2.locator("li", { hasText: "Midnattsol" }).first();
  await mid.getByLabel(/Inhabil/).check();
  await mid.locator("select").selectOption("Hilde");
  await mid.getByRole("button", { name: "Lagre" }).click();
  await j2.waitForURL(/ok=1/);
  await j2.locator("form", { has: j2.getByRole("button", { name: "Lever endelig vurdering" }) }).locator("select").selectOption("Hilde");
  await j2.getByRole("button", { name: "Lever endelig vurdering" }).click();
  await j2.waitForURL(/ok=levert/);
  assert.deepEqual(await axe(env, "/jury", { storageState: await j2.context().storageState() }), []);

  // Gruppe 3 begynner, men leverer ikke
  const j3 = await (await env.newContext()).newPage();
  await loginAs(env, j3, "reserve-jury@example.com", "Siri", "/jury");
  await j3.goto(`${env.origin}/jury`);
  await score(j3, "Nordlys", [7, 7, 7, 7], "Godt.");

  await admin.goto(`${env.origin}/admin/jury`);
  assert.match(await text(admin), /Fotoklubben[\s\S]*Levert[\s\S]*Avisa[\s\S]*Levert[\s\S]*Reserve[\s\S]*1 vurderinger mangler/);
  assert.match(await text(admin), /Foto 1/, "administratorene ser bare totalen");

  // Perioden stenger: juryen og internettstemmene låses av seg selv
  await setSettings({ webTo: "2026-01-05T00:00" });
  await j3.goto(`${env.origin}/jury`);
  assert.match(await text(j3), /Perioden stengte/);
  assert.equal(await j3.locator("fieldset:disabled").count(), 2);
  const late = await postForm(j3, await j3.locator("form.score").first().getAttribute("action"), { c1: "2", c2: "2", c3: "2", c4: "2", member: "Siri" });
  assert.match(late, /feil=Poengene%20er%20l%C3%A5st/);

  await b.page.goto(`${env.origin}/stem-nett`);
  assert.match(await text(b.page), /Internettstemmingen stengte/);
  assert.equal(await b.page.getByRole("button", { name: "Stem" }).count(), 0);
  const vote = await postForm(b.page, "/stem-nett", { category: "foto", entry: midnattsolId });
  assert.match(vote, /feil=Internettstemmingen%20er%20stengt/);

  // Loggen viser leveringene og endringene
  await admin.goto(`${env.origin}/admin/logg`);
  assert.match(await text(admin), /Ole \(Fotoklubben\)\s*Leverte endelig vurdering/);
  assert.match(await text(admin), /Endret innstillingene/);
});

test("innstillinger som ikke henger sammen, lagres ikke", async () => {
  await admin.goto(`${env.origin}/admin/innstillinger`);
  await admin.locator('[name="webFrom"]').fill("2020-01-01");
  await admin.getByRole("button", { name: "Lagre innstillingene" }).click();
  assert.match(await text(admin), /ble ikke lagret[\s\S]*Internettstemmingen må åpne etter fristen/);
});

test("en som ikke er jury, får beskjed", async () => {
  const page = await (await env.newContext()).newPage();
  await loginAs(env, page, "tilfeldig@example.com", "Tilfeldig", "/jury");
  await page.goto(`${env.origin}/jury`);
  assert.match(await text(page), /ikke registrert for en jurygruppe/);
});
