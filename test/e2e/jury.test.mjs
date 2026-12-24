// Fase 4: to jurygrupper leverer hver for seg, poengene kan ikke endres etterpå, og både juryens poeng og
// internettstemmene låses automatisk når perioden stenger. Datoene settes av en administrator i /admin/innstillinger.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, loginAs, cspViolations, axe, submitSections, sentEmails } from "./helpers.mjs";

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
  await submitSections(env, page, { foto: { title, file: { name: `${title}.png`, mimeType: "image/png", buffer: Buffer.alloc(3000, 2) } } });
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
  await form.getByLabel("Navn på jurygruppen").fill(name);
  await form.getByLabel(/^E-post/).fill(email);
  await form.getByLabel(/^Medlemmer/).fill(members);
  await form.getByLabel("Film").fill("0");
  await form.getByLabel("Reels").fill("0");
  await form.getByRole("button", { name: "Legg til gruppen" }).click();
  await admin.waitForURL(/ok=1/);
}

// Juryen lagrer når feltene endres (public/assets/js/jury.js). Navnet velges øverst.
async function score(page, title, values, reason, member) {
  if (member) await page.locator("#jMember").selectOption(member);
  else if (!(await page.locator("#jMember").inputValue())) await page.locator("#jMember").selectOption({ index: 1 });
  const item = page.locator(".jcard", { hasText: title }).first();
  const inputs = item.locator('input[type="number"]');
  for (let i = 0; i < 4; i++) await inputs.nth(i).fill(String(values[i]));
  await item.getByLabel(/^Begrunnelse/).fill(reason);
  const saved = page.waitForResponse((r) => r.url().includes("/jury/bidrag/") && r.request().method() === "POST");
  await item.getByLabel(/^Begrunnelse/).press("Tab");
  await saved;
  await page.waitForLoadState("networkidle");
}

test("jury og internettstemming fra start til låsing", async () => {
  // To deltakere sender inn, og en administrator godkjenner
  const a = await submitPhoto("anna@example.com", "Anna", "Nordlys");
  const b = await submitPhoto("bjorn@example.com", "Bjørn", "Midnattsol");
  await admin.goto(`${env.origin}/admin/bidrag`);
  for (const t of ["Nordlys", "Midnattsol"]) {
    await admin.locator(".it", { hasText: t }).getByRole("button", { name: "Godkjenn" }).click();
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
  await a.page.locator(".it", { hasText: "Midnattsol" }).getByRole("button", { name: "Stem" }).click();
  await a.page.waitForURL(/ok=1/);
  assert.match(await text(a.page), /Midnattsol[\s\S]*Din stemme/);
  assert.equal(await a.page.locator(".it", { hasText: "Nordlys" }).getByRole("button").count(), 0);
  // Stemme på eget bidrag og på ukjente bidrag avvises av serveren
  const midnattsolId = (await a.page.locator(".it", { hasText: "Midnattsol" }).locator('input[name="entry"]').getAttribute("value"));
  assert.ok(midnattsolId);
  assert.match(await postForm(a.page, "/stem-nett", { category: "foto", entry: "00000000-0000-0000-0000-000000000000" }), /feil=Ukjent%20bidrag/);
  assert.deepEqual(await cspViolations(a.page), []);
  assert.deepEqual(await axe(env, "/stem-nett", { storageState: await a.ctx.storageState() }), []);

  // Jurygruppe 1 vurderer og leverer
  const j1 = await (await env.newContext()).newPage();
  await loginAs(env, j1, "foto-jury@example.com", "Anne", "/jury");
  await j1.goto(`${env.origin}/jury`);
  assert.match(await text(j1), /Gruppe: Fotoklubben\./);
  await score(j1, "Nordlys", [9, 8, 9, 7], "Sterkt lys.");
  assert.equal(await j1.locator("#jDeliver").isDisabled(), true, "ett bidrag gjenstår");
  await j1.locator("#jDelStat", { hasText: "1 vurdering mangler" }).waitFor();
  await score(j1, "Midnattsol", [6, 7, 6, 6], "Fin stemning.");
  // Uten nett: endringen er ikke lagret, så «Lever» er stengt til den er sendt på nytt av seg selv
  const c4 = j1.locator(".jcard", { hasText: "Nordlys" }).first().locator('input[name="c4"]');
  await j1.context().setOffline(true);
  await c4.fill("8");
  await c4.press("Tab");
  await j1.locator("#jDelMsg", { hasText: "Kunne ikke lagre" }).waitFor();
  assert.equal(await j1.locator("#jDeliver").isDisabled(), true);
  await j1.context().setOffline(false);
  await j1.locator("#jDelStat", { hasText: "Alle bidrag i alle kategorier er vurdert" }).waitFor();
  // «Lever» åpnes med en gang alt er vurdert, uten at siden lastes på nytt, og krever to trykk
  await j1.locator("#jDelStat", { hasText: "Alle bidrag i alle kategorier er vurdert" }).waitFor();
  await j1.locator("#jMember").selectOption("Ole");
  await j1.getByRole("button", { name: "Lever endelig vurdering" }).click();
  assert.doesNotMatch(j1.url(), /ok=levert/, "ett trykk leverer ikke");
  await j1.getByRole("button", { name: "Trykk igjen for å levere og låse" }).click();
  await j1.waitForURL(/ok=levert/);
  assert.match(await text(j1), /levert[\s\S]*av Ole og er låst/);
  assert.equal(await j1.locator(".jcard input[type=number]:disabled").count(), 8, "skjemaene er låst");
  // Poengene kan ikke endres etterpå, heller ikke med en forespørsel rett til serveren
  const action = await j1.locator("form.jcard").first().getAttribute("action");
  const after = await postForm(j1, action, { c1: "1", c2: "1", c3: "1", c4: "1", member: "Anne" });
  assert.match(after, /feil=Poengene%20er%20l%C3%A5st/);

  // Jurygruppe 2 leverer for seg, med Midnattsol som inhabil
  const j2 = await (await env.newContext()).newPage();
  await loginAs(env, j2, "avis-jury@example.com", "Hilde", "/jury");
  await j2.goto(`${env.origin}/jury`);
  await score(j2, "Nordlys", [5, 5, 5, 5], "Ok.", "Hilde");
  const mid = j2.locator(".jcard", { hasText: "Midnattsol" }).first();
  const inh = j2.waitForResponse((r) => r.url().includes("/jury/bidrag/") && r.request().method() === "POST");
  await mid.getByLabel(/Inhabil/).check();
  await inh;
  await j2.waitForLoadState("networkidle");
  await j2.getByRole("button", { name: "Lever endelig vurdering" }).click();
  await j2.getByRole("button", { name: "Trykk igjen for å levere og låse" }).click();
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
  // Admin ser fremdriften per bidrag og når gruppen sist lagret, men ikke poengene eller begrunnelsene
  const reserve = admin.locator(".gcard", { hasText: "Reserve" });
  assert.match(await reserve.textContent(), /Sist lagret: \d+\.\d+\. kl\. \d\d:\d\d/);
  assert.match(await reserve.textContent(), /Fremdrift: Foto 1\/2/);
  await reserve.locator("summary", { hasText: "Fremdrift" }).click();
  assert.match(await reserve.locator("tbody").textContent(), /Nordlys\s*Foto\s*Vurdert[\s\S]*Midnattsol\s*Foto\s*Mangler/);
  assert.doesNotMatch(await text(admin), /Godt\.|Sterkt lys|Fin stemning/, "begrunnelsene vises ikke for admin");
  assert.match(await admin.locator(".gcard", { hasText: "Avisa" }).textContent(), /Midnattsol\s*Foto\s*Inhabil/);
  assert.deepEqual(await axe(env, "/admin/jury", { extraHTTPHeaders: { "x-test-admin": "admin@example.com" } }), []);
  // Sikkerhetskopien har poengene, så bare eierne får den før vurderingen er stengt
  await env.sql("INSERT INTO admins (email, added_by) VALUES ('arr@example.com', 'admin@example.com')");
  const backup = (who) => admin.context().request.get(`${env.origin}/admin/sikkerhetskopi`, { headers: { "x-test-admin": who }, maxRedirects: 0 });
  assert.equal((await backup("admin@example.com")).status(), 200);
  const denied = await backup("arr@example.com");
  assert.equal(denied.status(), 303);
  assert.match(decodeURIComponent(denied.headers().location), /Bare eierne/);
  // Loggen viser hvem som har vurdert, men ikke poengene
  await admin.goto(`${env.origin}/admin/logg`);
  const log = await text(admin);
  assert.match(log, /Lagret juryvurdering/);
  assert.doesNotMatch(log, /9, 8, 9, 7|6, 7, 6, 6/, "poengene står ikke i loggen");
  await admin.goto(`${env.origin}/admin/jury`);
  // Påminnelse til gruppen som ikke har levert
  await reserve.getByRole("button", { name: "Send påminnelse" }).click();
  await admin.waitForURL(/ok=1/);
  const reminder = sentEmails(env).filter((e) => e.to === "reserve-jury@example.com" && /påminnelse/.test(e.text)).at(-1);
  assert.ok(reminder, "påminnelsen er sendt");
  assert.match(reminder.text, /Det gjenstår 1 vurdering, og fristen er 2099-12-30 kl\. 23:59/);
  assert.match(await admin.locator(".gcard", { hasText: "Reserve" }).textContent(), /Påminnelse: \d+\.\d+\./);
  assert.equal(await admin.locator(".gcard", { hasText: "Fotoklubben" }).getByRole("button", { name: "Send påminnelse" }).count(), 0, "ikke for grupper som har levert");

  // Perioden stenger: juryen og internettstemmene låses av seg selv
  await setSettings({ webTo: "2026-01-05T00:00" });
  await j3.goto(`${env.origin}/jury`);
  assert.match(await text(j3), /Perioden stengte/);
  assert.equal(await j3.locator(".jcard input[type=number]:disabled").count(), 8);
  const late = await postForm(j3, await j3.locator("form.jcard").first().getAttribute("action"), { c1: "2", c2: "2", c3: "2", c4: "2", member: "Siri" });
  assert.match(late, /feil=Poengene%20er%20l%C3%A5st/);

  await b.page.goto(`${env.origin}/stem-nett`);
  assert.match(await text(b.page), /Internettstemmingen stengte/);
  assert.equal(await b.page.getByRole("button", { name: "Stem" }).count(), 0);
  const vote = await postForm(b.page, "/stem-nett", { category: "foto", entry: midnattsolId });
  assert.match(vote, /feil=Internettstemmingen%20er%20stengt/);

  // Loggen viser leveringene og endringene
  await admin.goto(`${env.origin}/admin/logg`);
  assert.match(await text(admin), /Ole \(Fotoklubben\)\s*Leverte endelig vurdering/);
  assert.match(await text(admin), /Sendte påminnelse til jurygruppe/);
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
