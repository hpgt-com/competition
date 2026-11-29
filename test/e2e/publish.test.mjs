// Fase 6: publisering (forhåndsvisningen og pakken med siden og bildene), sikkerhetskopi, sletting av personopplysninger, nullstilling og
// gjenoppretting. Pull requesten til hpgt-web krever GitHub-appen og testes mot hpgt-web med pakken (docs/operations.md).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, loginAs, axe, cspViolations } from "./helpers.mjs";

let env;
let admin;
const ADMIN = { extraHTTPHeaders: { "x-test-admin": "admin@example.com" } };
before(async () => {
  env = await setup();
  admin = await (await env.newContext(ADMIN)).newPage();
});
after(() => env.close());

// Et lite, gyldig PNG-bilde (2×2 piksler), så nettleseren kan skalere det
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==", "base64");

async function submit(email, name, title) {
  const page = await (await env.newContext()).newPage();
  await loginAs(env, page, email, name);
  await page.goto(`${env.origin}/send-inn`);
  await page.getByRole("radio", { name: /^Foto/ }).check();
  await page.getByLabel("Tittel").fill(title);
  await page.getByLabel("Fil", { exact: true }).setInputFiles({ name: `${title}.png`, mimeType: "image/png", buffer: PNG });
  await page.getByLabel(/Jeg har lest og godtar/).check();
  await page.getByRole("button", { name: "Send inn" }).click();
  await page.waitForURL(/\/mine\?sendt/);
  await page.context().close();
}

const api = (path, init = {}) => admin.context().request.fetch(env.origin + path, { headers: { origin: env.origin }, ...init });
const show = (action, args = {}) => api("/api/show", { method: "POST", data: { action, ...args } });
const zipNames = (buf) => {
  const names = [];
  for (let i = 0; i + 46 < buf.length; i++) {
    if (buf.readUInt32LE(i) === 0x02014b50) names.push(buf.subarray(i + 46, i + 46 + buf.readUInt16LE(i + 28)).toString("utf8"));
  }
  return names;
};

test("publisering, sikkerhetskopi, sletting, nullstilling og gjenoppretting", async () => {
  await submit("a@example.com", "Anna Ås", "Nordlys over Kvitfjell");
  await submit("b@example.com", "Bjørn", "Midnattsol");
  await admin.goto(`${env.origin}/admin/bidrag`);
  for (const t of ["Nordlys over Kvitfjell", "Midnattsol"]) {
    await admin.locator(".it", { hasText: t }).getByRole("button", { name: "Godkjenn" }).click();
    await admin.waitForURL(/ok=1/);
  }

  // Kåringen i foto, uten jury, med stemmer for hånd, kjørt til podiet
  assert.ok((await show("prepare")).ok());
  assert.ok((await show("manual", { counts: Object.fromEntries((await (await api("/api/admin/publish?include=images")).json()).images.map((img, i) => [img.id, { hall: i === 0 ? 10 : 3 }])) })).ok());
  for (let i = 0; i < 20; i++) await show("next");

  // Forhåndsvisning
  const preview = await (await api("/api/admin/publish?include=winners,scores,images,rules")).json();
  assert.equal(preview.page, "src/content/pages/konkurranser/2027.md");
  assert.match(preview.markdown, /winnerPhoto: "Anna Ås"/);
  assert.match(preview.markdown, /\| 1\. \| Nordlys over Kvitfjell \(Anna Ås\) \| 0 \| 0 \| 36 \| 36 \|/);
  assert.deepEqual(preview.images.map((i) => i.path).sort(), [
    "public/media/competitions/2027/entries/midnattsol-bjorn.jpg",
    "public/media/competitions/2027/entries/nordlys-over-kvitfjell-anna-as.jpg",
  ]);
  assert.deepEqual(preview.notDone, ["film", "reels"]);

  // Pakken med siden og bildene skalert til JPEG
  await admin.goto(`${env.origin}/admin/publiser`);
  assert.equal(await admin.getByRole("button", { name: "Send til hpgt.com" }).isDisabled(), true, "uten GitHub-appen");

  // Forhåndsvisningen i en ny fane, formatert som på hpgt.com, med bildene fra originalene
  const [tab] = await Promise.all([admin.context().waitForEvent("page"), admin.getByRole("button", { name: "Forhåndsvis siden" }).click()]);
  await tab.waitForLoadState();
  assert.match(tab.url(), /\/admin\/publiser\/visning\?include=winners&include=scores/);
  assert.equal(await tab.getByRole("heading", { level: 1 }).textContent(), "Foto- og videokonkurransen 2027");
  assert.ok(await tab.getByRole("cell", { name: "Nordlys over Kvitfjell (Anna Ås)" }).isVisible());
  const loaded = await tab.locator("#innsendte-bilder + ul img").evaluateAll((imgs) => imgs.map((i) => i.complete && i.naturalWidth > 0));
  assert.deepEqual(loaded, [true, true], "bildene vises");
  assert.deepEqual(await cspViolations(tab).catch(() => undefined) ?? [], []);
  assert.deepEqual(await axe(env, new URL(tab.url()).pathname + new URL(tab.url()).search, ADMIN), []);
  await tab.close();

  await admin.getByText("For den som drifter nettsiden").click();
  const [download] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("button", { name: "Last ned pakke" }).click()]);
  const zip = await (async () => {
    const chunks = [];
    for await (const c of await download.createReadStream()) chunks.push(c);
    return Buffer.concat(chunks);
  })();
  assert.deepEqual(zipNames(zip).sort(), [
    "public/media/competitions/2027/entries/midnattsol-bjorn.jpg",
    "public/media/competitions/2027/entries/nordlys-over-kvitfjell-anna-as.jpg",
    "src/content/pages/konkurranser/2027.md",
  ]);
  assert.ok(zip.includes(Buffer.from([0xff, 0xd8, 0xff])), "bildene er JPEG");

  // Sikkerhetskopi
  const backupRes = await api("/admin/sikkerhetskopi");
  assert.match(backupRes.headers()["content-disposition"], /konkurranse-2027-\d{4}-\d{2}-\d{2}\.json/);
  const backup = await backupRes.json();
  assert.equal(backup.tables.entries.length, 2);
  assert.ok(backup.tables.users.some((u) => u.email === "a@example.com"));
  assert.equal(backup.tables.login_tokens, undefined, "uten innlogginger");

  // Sletting av personopplysninger
  await admin.goto(`${env.origin}/admin/aar`);
  await admin.getByLabel("Skriv SLETT for å slette nå").fill("SLETT");
  await admin.getByRole("button", { name: "Slett personopplysninger" }).click();
  await admin.waitForURL(/ok=1/);
  assert.match(await admin.textContent("main"), /Slettet \d{4}-\d{2}-\d{2}/);
  const after = await (await api("/admin/sikkerhetskopi")).json();
  assert.ok(after.tables.users.every((u) => u.email.endsWith("@invalid")), "e-postene er borte");
  assert.ok(after.tables.users.some((u) => u.name === "Anna Ås"), "navnene står");
  assert.ok(after.tables.audit_log.every((r) => !r.actor.includes("@")), "ingen e-post i loggen");
  assert.equal((await api(`/admin/bidrag/${after.tables.entries[0].id}/fil`)).status(), 404, "originalfilene er slettet");

  // Nullstilling til neste år
  await admin.getByLabel("Skriv NULLSTILL for å fortsette").fill("NULLSTILL");
  await admin.getByRole("button", { name: "Nullstill til 2028" }).click();
  await admin.waitForURL(/ok=1/);
  const fresh = await (await api("/admin/sikkerhetskopi")).json();
  assert.equal(fresh.tables.entries.length, 0);
  assert.equal(JSON.parse(fresh.tables.settings.find((s) => s.key === "season").value).deadline, "2028-10-15T18:00");
  assert.match(await (await api("/regler")).text(), /Foto- og videokonkurransen 2028/);

  // Gjenoppretting inn i den tomme databasen
  await admin.goto(`${env.origin}/admin/aar`);
  await admin.getByLabel("Sikkerhetskopi (JSON)").setInputFiles({ name: "kopi.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await admin.getByRole("button", { name: "Gjenopprett" }).click();
  await admin.waitForURL(/ok=1/);
  assert.equal((await (await api("/admin/sikkerhetskopi")).json()).tables.entries.length, 2);
  // En gang til går ikke: databasen er ikke tom
  await admin.goto(`${env.origin}/admin/aar`);
  await admin.getByLabel("Sikkerhetskopi (JSON)").setInputFiles({ name: "kopi.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await admin.getByRole("button", { name: "Gjenopprett" }).click();
  await admin.waitForURL(/feil=/);
  assert.match(await admin.textContent("main"), /bare inn i en tom database/);
});
