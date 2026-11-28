// Fase 5: kåringen med kontroll, storskjerm og mobiler i salen. Ferdig-kriteriet (generalprøve med ekte mobiler
// gjennom alle tre kategoriene) gjøres for hånd mot testmiljøet. Her går én kategori gjennom hele løpet med to mobiler,
// og en annen får stemmer for hånd.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, loginAs, cspViolations, watchErrors, MOBILE, axe } from "./helpers.mjs";

let env;
let admin;
const ADMIN = { extraHTTPHeaders: { "x-test-admin": "styret@example.com" } };
before(async () => {
  env = await setup();
  admin = await (await env.newContext(ADMIN)).newPage();
});
after(() => env.close());

async function submit(email, name, title, category = "foto") {
  const page = await (await env.newContext()).newPage();
  await loginAs(env, page, email, name);
  await page.goto(`${env.origin}/send-inn`);
  await page.getByRole("radio", { name: new RegExp(`^${category === "foto" ? "Foto" : "Film"}`) }).check();
  await page.getByLabel("Tittel").fill(title);
  const file = category === "foto"
    ? { name: `${title}.png`, mimeType: "image/png", buffer: Buffer.alloc(3000, 3) }
    : { name: `${title}.mp4`, mimeType: "video/mp4", buffer: Buffer.alloc(3000, 4) };
  await page.getByLabel("Fil", { exact: true }).setInputFiles(file);
  await page.getByLabel(/Jeg har lest og godtar/).check();
  await page.getByRole("button", { name: "Send inn" }).click();
  await page.waitForURL(/\/mine\?sendt/);
  await page.context().close();
}

test("kåringen: presentasjon, stemmer i salen, avsløring, angre, pause og podiet", async () => {
  for (const [i, t] of ["Lys", "Fjell", "Hav"].entries()) await submit(`p${i}@example.com`, `Deltaker ${i}`, t);
  await submit("film@example.com", "Filmer", "Flyfilm", "film");
  await admin.goto(`${env.origin}/admin/bidrag`);
  for (const t of ["Lys", "Fjell", "Hav", "Flyfilm"]) {
    await admin.locator("li", { hasText: t }).getByRole("button", { name: "Godkjenn" }).click();
    await admin.waitForURL(/ok=1/);
  }
  // Én jurygruppe som har vurdert alle fotoene
  await admin.goto(`${env.origin}/admin/jury`);
  const form = admin.locator("form", { has: admin.getByRole("button", { name: "Legg til gruppen" }) });
  await form.getByLabel("Navn på gruppen").fill("Juryen");
  await form.getByLabel(/^E-post/).fill("jury@example.com");
  await form.getByLabel(/^Medlemmer/).fill("Kari");
  await form.getByRole("button", { name: "Legg til gruppen" }).click();
  await admin.waitForURL(/ok=1/);
  await admin.goto(`${env.origin}/admin/innstillinger`);
  for (const [k, v] of Object.entries({ periodFrom: "2026-01-01", periodTo: "2026-01-02", deadline: "2026-01-03T00:00", webFrom: "2026-01-04", webTo: "2099-12-30T23:59", eventDate: "2099-12-31", wN: "0" })) await admin.locator(`[name="${k}"]`).fill(v);
  await admin.getByRole("button", { name: "Lagre innstillingene" }).click();
  await admin.waitForURL(/ok=1/);
  const jury = await (await env.newContext()).newPage();
  await loginAs(env, jury, "jury@example.com", "Kari", "/jury");
  await jury.goto(`${env.origin}/jury`);
  for (const [t, v] of [["Lys", 9], ["Fjell", 5], ["Hav", 7]]) {
    const item = jury.locator("li", { hasText: t }).first();
    const inputs = item.locator('input[type="number"]');
    for (let i = 0; i < 4; i++) await inputs.nth(i).fill(String(v));
    await item.getByLabel(/^Begrunnelse/).fill(`Begrunnelse for ${t}.`);
    await item.locator("select").selectOption("Kari");
    await item.getByRole("button", { name: "Lagre" }).click();
    await jury.waitForURL(/ok=1/);
  }

  // Storskjerm og kontroll
  const screen = await (await env.newContext({ ...ADMIN, viewport: { width: 1600, height: 900 } })).newPage();
  const screenErrors = watchErrors(screen);
  await screen.goto(`${env.origin}/skjerm`);
  const control = await (await env.newContext(ADMIN)).newPage();
  await control.goto(`${env.origin}/kontroll`);
  await control.getByText("Tilkoblet.").waitFor();
  await control.getByRole("button", { name: "Klargjør kategorien" }).click();
  await control.getByText(/Foto \(3\)/).waitFor();
  await control.getByRole("button", { name: "Åpne stemmingen" }).click();
  await control.locator("#c-status", { hasText: /kode \d{6}/ }).waitFor();
  const code = (await control.textContent("#c-status")).match(/kode (\d{6})/)[1];
  await screen.locator("#s-join:not([hidden])").waitFor();
  assert.equal(await screen.textContent("#s-code"), `${code.slice(0, 3)} ${code.slice(3)}`);
  await screen.waitForFunction(() => { const img = document.getElementById("s-qr"); return img.complete && img.naturalWidth > 0; });

  // To mobiler stemmer, og én endrer stemmen
  const phones = [];
  for (const choice of ["Hav", "Fjell"]) {
    const phone = await (await env.newContext(MOBILE)).newPage();
    await phone.goto(`${env.origin}/stem?k=${code}`);
    await phone.getByRole("radio", { name: new RegExp(choice) }).check();
    await phone.getByRole("button", { name: "Stem" }).click();
    await phone.getByText("Stemmen er registrert").waitFor();
    phones.push(phone);
  }
  await phones[1].getByRole("radio", { name: /Hav/ }).check();
  await phones[1].getByRole("button", { name: "Endre stemmen" }).click();
  await phones[1].getByText("Stemmen er registrert").waitFor();
  await control.locator("#c-status", { hasText: "2 stemmer i salen" }).waitFor();
  assert.deepEqual(await axe(env, `/stem?k=${code}`, MOBILE), []);
  assert.deepEqual(await cspViolations(phones[0]), []);

  // Feil kode avvises
  const wrong = await (await env.newContext(MOBILE)).newPage();
  await wrong.goto(`${env.origin}/stem?k=000000`);
  await wrong.getByRole("radio", { name: /Lys/ }).check();
  await wrong.getByRole("button", { name: "Stem" }).click();
  await wrong.getByText("Feil kode").waitFor();

  // Presentasjonen av bidragene på storskjermen, med filene fra Cache Storage
  const next = () => control.locator("#c-next").click();
  await next();
  await screen.locator("#s-present:not([hidden]) #s-media img").waitFor();
  await control.locator("#c-ready", { hasText: "3 av 3 filer" }).waitFor();
  await next(); await next();
  await next(); // ferdig med presentasjonen
  await control.locator("#c-next", { hasText: "Start avsløringen" }).waitFor();

  // Avsløringen låser salen
  await next();
  await control.locator("#c-status", { hasText: "Juryens poeng" }).waitFor();
  await phones[0].goto(`${env.origin}/stem`);
  await phones[0].getByText("Stemmingen er ikke åpen").waitFor();

  // Begrunnelse først, så poengene for svakeste bidrag (Fjell)
  await next();
  await screen.locator("#s-reason:not([hidden])", { hasText: "Begrunnelse for Fjell." }).waitFor();
  await next();
  await screen.locator("#s-board tr.last", { hasText: "Fjell" }).waitFor();
  // Angre og gjenta
  await control.getByRole("button", { name: "Angre" }).click();
  await screen.locator("#s-reason:not([hidden])").waitFor();
  // Tastaturet på storskjermen (klikker): pil høyre er neste
  await screen.keyboard.press("ArrowRight");
  await screen.locator("#s-board tr.last", { hasText: "Fjell" }).waitFor();
  // Pause
  await control.getByRole("button", { name: "Pause" }).click();
  await screen.locator("#s-pause:not([hidden])").waitFor();
  await control.getByRole("button", { name: "Pause" }).click();
  await screen.locator("#s-pause[hidden]").waitFor({ state: "attached" });

  // Resten av juryen, salen og podiet
  // Hvert steg endrer noe i kontrollen: knappen, statusen eller tavla
  const fingerprint = () => control.evaluate(() => ["c-next", "c-status", "c-board"].map((id) => document.getElementById(id).textContent).join("|"));
  for (let i = 0; i < 30; i++) {
    if ((await control.textContent("#c-next")) === "Ferdig") break;
    const before = await fingerprint();
    await next();
    await control.waitForFunction((b) => ["c-next", "c-status", "c-board"].map((id) => document.getElementById(id).textContent).join("|") !== b, before);
  }
  // Sluttresultat: jury (plasspoeng × 6) og salen (plasspoeng × 4): Lys 72 + 0, Hav 60 + 48, Fjell 48 + 0
  await screen.locator("#s-podium:not([hidden])").waitFor();
  const podium = await screen.locator("#s-podium .step.shown .title").allTextContents();
  assert.deepEqual(podium.sort(), ["Fjell", "Hav", "Lys"].sort());
  assert.equal(await screen.textContent("#s-podium .place-1 .title"), "Hav");
  assert.equal(await screen.textContent("#s-podium .place-2 .title"), "Lys");
  assert.deepEqual(await cspViolations(screen), []);
  assert.deepEqual(screenErrors, []);

  // Stemmer for hånd i film
  await control.getByRole("link", { name: /Film/ }).click();
  await control.locator("#c-status", { hasText: "Film" }).waitFor();
  await control.getByRole("button", { name: "Klargjør kategorien" }).click();
  await control.locator("#c-manual input[data-kind=hall]").first().waitFor();
  await control.locator("#c-manual input[data-kind=hall]").first().fill("17");
  await control.getByRole("button", { name: "Lagre stemmene" }).click();
  await control.locator("#c-status", { hasText: "stemmer lagt inn for hånd" }).waitFor();

  await admin.goto(`${env.origin}/admin/logg`);
  const log = await admin.textContent("main");
  assert.match(log, /Startet avsløringen i Foto/);
  assert.match(log, /La inn stemmer for hånd i Film/);
});

test("storskjerm, kontroll og kommandoer krever admin", async () => {
  for (const path of ["/skjerm", "/kontroll", "/fjernkontroll", "/skjerm/qr.svg?k=123456"]) {
    assert.equal((await fetch(env.origin + path)).status, 403, path);
  }
  const res = await fetch(`${env.origin}/api/show`, { method: "POST", headers: { origin: env.origin, "content-type": "application/json" }, body: '{"action":"next"}' });
  assert.equal(res.status, 403);
});
