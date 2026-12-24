// Fase 5: kåringen med kontroll, storskjerm og mobiler i salen. Ferdig-kriteriet (generalprøve med ekte mobiler
// gjennom alle tre kategoriene) gjøres for hånd mot testmiljøet. Her går én kategori gjennom hele løpet med to mobiler,
// og en annen får stemmer for hånd.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, loginAs, cspViolations, watchErrors, MOBILE, axe, submitSections } from "./helpers.mjs";

let env;
let admin;
const ADMIN = { extraHTTPHeaders: { "x-test-admin": "admin@example.com" } };
before(async () => {
  env = await setup();
  admin = await (await env.newContext(ADMIN)).newPage();
});
after(() => env.close());

// Meldingen på mobilen når koden er feil
async function wrongCode(code) {
  const phone = await (await env.newContext(MOBILE)).newPage();
  await phone.goto(`${env.origin}/stem?k=${code === "111111" ? "222222" : "111111"}`);
  const text = await phone.locator("p.msg[role=alert]").textContent();
  await phone.context().close();
  return text;
}

async function submit(email, name, title, category = "foto") {
  const page = await (await env.newContext()).newPage();
  await loginAs(env, page, email, name);
  const file = category === "foto"
    ? { name: `${title}.png`, mimeType: "image/png", buffer: Buffer.alloc(3000, 3) }
    : { name: `${title}.mp4`, mimeType: "video/mp4", buffer: Buffer.alloc(3000, 4) };
  await submitSections(env, page, { [category]: { title, file, url: category === "foto" ? "" : "https://youtu.be/abc123" } });
  await page.context().close();
}

test("kåringen: presentasjon, stemmer i salen, avsløring, angre, pause og podiet", async () => {
  for (const [i, t] of ["Lys", "Fjell", "Hav"].entries()) await submit(`p${i}@example.com`, `Deltaker ${i}`, t);
  await submit("film@example.com", "Filmer", "Flyfilm", "film");
  await admin.goto(`${env.origin}/admin/bidrag`);
  for (const t of ["Lys", "Fjell", "Hav", "Flyfilm"]) {
    await admin.locator(".it", { hasText: t }).getByRole("button", { name: "Godkjenn" }).click();
    await admin.waitForURL(/ok=1/);
  }
  // Én jurygruppe som har vurdert alle fotoene
  await admin.goto(`${env.origin}/admin/jury`);
  const form = admin.locator("form", { has: admin.getByRole("button", { name: "Legg til gruppen" }) });
  await form.getByLabel("Navn på jurygruppen").fill("Juryen");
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
  // Juryen lagrer når feltene endres (public/assets/js/jury.js)
  await jury.locator("#jMember").selectOption("Kari");
  for (const [t, v] of [["Lys", 9], ["Fjell", 5], ["Hav", 7]]) {
    const item = jury.locator(".jcard", { hasText: t }).first();
    const inputs = item.locator('input[type="number"]');
    for (let i = 0; i < 4; i++) await inputs.nth(i).fill(String(v));
    await item.getByLabel(/^Begrunnelse/).fill(`Begrunnelse for ${t}.`);
    const saved = jury.waitForResponse((r) => r.url().includes("/jury/bidrag/") && r.request().method() === "POST" && r.ok());
    await item.getByLabel(/^Begrunnelse/).press("Tab");
    await saved;
  }
  await jury.waitForLoadState("networkidle");

  // Storskjerm og kontroll
  const screen = await (await env.newContext({ ...ADMIN, viewport: { width: 1600, height: 900 } })).newPage();
  const screenErrors = watchErrors(screen);
  const fileRequests = [];
  // Alt storskjermen får over WebSocket: aldri fasiten eller tallene per bidrag
  const frames = [];
  screen.on("websocket", (ws) => ws.on("framereceived", (f) => frames.push(String(f.payload))));
  screen.on("request", (r) => r.url().includes("/skjerm/fil/") && fileRequests.push(r.url()));
  await screen.goto(`${env.origin}/skjerm`);
  const control = await (await env.newContext(ADMIN)).newPage();
  await control.goto(`${env.origin}/kontroll`);
  await control.locator("#cStat", { hasText: "Status:" }).waitFor();
  assert.equal(await control.textContent("#cNext"), "Klargjør kategorien først");
  await control.getByRole("button", { name: "Klargjør for visning" }).click();
  await control.locator("#cStat", { hasText: "/3" }).waitFor();
  await control.getByRole("button", { name: "Åpne stemmingen" }).click();
  await control.locator("#cStat", { hasText: /Kode for salen: \d{3} \d{3}/ }).waitFor();
  const code = (await control.textContent("#cStat")).match(/Kode for salen: (\d{3}) (\d{3})/).slice(1).join("");
  await screen.locator("#sHall", { hasText: `${code.slice(0, 3)} ${code.slice(3)}` }).waitFor();
  await screen.waitForFunction(() => { const img = document.querySelector("#sQr img"); return img && img.complete && img.naturalWidth > 0; });

  // Juryen og internettstemmingen er åpne til 2099, så fasiten og nettstemmene per bidrag er skjult for arrangøren
  assert.equal(await control.locator("#cFasitWait").isVisible(), true);
  assert.equal(await control.locator("#cTable tr").count(), 0);
  assert.equal(await control.locator("#cManual input[data-kind=web]").first().inputValue(), "");

  // To mobiler stemmer, og én endrer stemmen
  const phones = [];
  for (const choice of ["Hav", "Fjell"]) {
    const phone = await (await env.newContext(MOBILE)).newPage();
    await phone.goto(`${env.origin}/stem?k=${code}`);
    await phone.locator(".card", { hasText: choice }).getByRole("button", { name: "Stem på dette" }).click();
    await phone.getByText("Stemmen er registrert").waitFor();
    phones.push(phone);
  }
  await phones[1].locator(".card", { hasText: "Hav" }).getByRole("button", { name: "Stem på dette" }).click();
  await phones[1].locator(".card.sel", { hasText: "Hav" }).getByRole("button", { name: "Din stemme ✓" }).waitFor();
  await control.locator("#cStat", { hasText: "2 stemmer i salen" }).waitFor();
  assert.deepEqual(await axe(env, `/stem?k=${code}`, MOBILE), []);
  assert.deepEqual(await cspViolations(phones[0]), []);

  assert.equal(await wrongCode(code), "Koden stemmer ikke. Sjekk koden på storskjermen og prøv igjen.");

  // Uten riktig kode er knappene stengt, og serveren avviser feil kode
  const wrong = await (await env.newContext(MOBILE)).newPage();
  await wrong.goto(`${env.origin}/stem?k=000000`);
  await wrong.getByText("Skriv inn koden fra storskjermen for å stemme").waitFor();
  assert.equal(await wrong.getByRole("button", { name: "Stem på dette" }).first().isDisabled(), true);
  const entry = await phones[0].locator(".card", { hasText: "Lys" }).getByRole("button").getAttribute("value");
  const res = await wrong.context().request.post(`${env.origin}/stem`, { headers: { origin: env.origin }, form: { code: "000000", entry, "cf-turnstile-response": "test-pass" }, maxRedirects: 0 });
  assert.match(res.headers().location, /feil=Feil%20kode/);

  // Presentasjonen av bidragene på storskjermen, med filene fra Cache Storage
  const next = () => control.locator("#cNext").click();
  await next();
  await screen.locator(".screen.presenting #ovMedia img").waitFor();
  // Storskjermen har lastet ned filene i alle klargjorte kategoriene (3 foto og 1 film)
  await control.locator("#cReady li", { hasText: "Foto: 3 bidrag. Lastet ned på storskjermen." }).waitFor();
  await control.locator("#cReady li", { hasText: "Film: 1 bidrag. Lastet ned på storskjermen." }).waitFor();
  await control.locator("#cReady li", { hasText: "Reels: Ingen godkjente bidrag" }).waitFor();
  // Filene hentes med versjonen (størrelse og endringstid), så en byttet fil ikke vises fra cachen
  assert.ok(fileRequests.length >= 4, String(fileRequests.length));
  for (const u of fileRequests) assert.match(u, /\/skjerm\/fil\/[0-9a-f-]{36}\?v=\d+-\d+$/);
  await next(); await next();
  await next(); // ferdig med presentasjonen
  // Klikkene over venter ikke på svar: kommandoene tas én om gangen, så ingen av stegene blir borte
  await control.locator("#cNext", { hasText: "Steng stemmingen og start juryen" }).waitFor();

  // Avsløringen låser salen
  await next();
  await control.locator("#cStat", { hasText: "Juryens poeng" }).waitFor();
  // Mobilen laster siden på nytt selv når stemmingen stenger (public/assets/js/vote.js). En egen goto her kunne bli
  // avbrutt av den omlastingen og gjorde testen ustabil.
  await phones[0].getByText("Stemmingen er stengt").waitFor();

  // Avsløringen har startet: fasiten vises i Kåring, men sendes aldri til storskjermen
  await control.locator("#cTable tr").first().waitFor();
  assert.equal(await control.locator("#cFasitWait").isHidden(), true);
  assert.ok(frames.some((f) => f.includes('"type":"view"')));
  assert.ok(!frames.some((f) => /"fasit"|"manualRows"|"jurySum"/.test(f)));

  // Begrunnelse først, så poengene for svakeste bidrag (Fjell)
  await next();
  await screen.locator("#ov.why #ovWhy", { hasText: "Begrunnelse for Fjell." }).waitFor();
  await next();
  await screen.locator("#board .row.hit", { hasText: "Fjell" }).waitFor();
  // «Forrige» etter at avsløringen har startet, er det samme som å angre, og svarer med en gang
  const prev = await control.evaluate(async () => {
    const res = await fetch("/api/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"action":"prev"}', signal: AbortSignal.timeout(5000) });
    return res.status;
  });
  assert.equal(prev, 200);
  await screen.locator(".screen.presenting #ov.why").waitFor();
  await next();
  await screen.locator("#board .row.hit", { hasText: "Fjell" }).waitFor();
  // Angre og gjenta
  await control.getByRole("button", { name: "Angre siste steg" }).click();
  await screen.locator(".screen.presenting #ov.why").waitFor();
  // Tastaturet på storskjermen (klikker): pil høyre er neste
  await screen.keyboard.press("ArrowRight");
  await screen.locator("#board .row.hit", { hasText: "Fjell" }).waitFor();
  // Pause med B
  await screen.keyboard.press("b");
  await screen.locator(".screen.pausing").waitFor();
  await screen.keyboard.press("b");
  await screen.locator(".screen:not(.pausing)").waitFor();

  // Resten av juryen, salen og podiet
  // Hvert steg endrer noe i kontrollen: knappen, statusen eller tavla
  const ids = ["cNext", "cStat", "cTable"];
  const fingerprint = () => control.evaluate((x) => x.map((id) => document.getElementById(id).textContent).join("|"), ids);
  for (let i = 0; i < 30; i++) {
    if (/^(Kåringen er ferdig|Videre til neste kategori)/.test(await control.textContent("#cNext"))) break;
    const before = await fingerprint();
    await next();
    await control.waitForFunction(([b, x]) => x.map((id) => document.getElementById(id).textContent).join("|") !== b, [before, ids]);
  }
  // Sluttresultat: jury (plasspoeng × 6) og salen (plasspoeng × 4): Lys 72 + 0, Hav 60 + 48, Fjell 48 + 0
  await screen.locator(".screen.podiuming").waitFor();
  const podium = await screen.locator("#pods .pod.lit h4").allTextContents();
  assert.deepEqual(podium.sort(), ["Fjell", "Hav", "Lys"].sort());
  assert.equal(await screen.textContent("#pods .p1 h4"), "Hav");
  assert.equal(await screen.textContent("#pods .p2 h4"), "Lys");
  assert.deepEqual(await cspViolations(screen), []);
  assert.deepEqual(screenErrors, []);

  // Neste-knappen går videre til neste kategori (reels har ingen bidrag og kommer etter film), uten fanene i Kåring.
  // Film ble klargjort sammen med foto.
  assert.equal(await control.textContent("#cNext"), "Videre til neste kategori: Film");
  assert.equal(await screen.textContent("#sNext"), "Videre til neste kategori: Film");
  await next();
  await control.locator("#cTabs button.on", { hasText: "Film" }).waitFor();
  await screen.locator("#sCat", { hasText: "Film" }).waitFor();
  await screen.locator(".screen:not(.podiuming)").waitFor();
  await control.locator("#cNext", { hasText: "Vis bidrag 1 av 1" }).waitFor();

  // Stemmer for hånd i film (to trykk, som i prototypen)
  await control.locator("#cStat", { hasText: "Stemmingen i salen er ikke åpnet" }).waitFor();
  await control.locator("#cManual input[data-kind=hall]").first().waitFor();
  await control.locator("#cManual input[data-kind=hall]").first().fill("17");
  await control.getByRole("button", { name: "Bruk disse tallene" }).click();
  await control.getByRole("button", { name: "Trykk igjen for å erstatte stemmene" }).click();
  await control.locator("#cStat", { hasText: "17 stemmer i salen" }).waitFor();

  // Testmiljøet: «Nullstill kåringen» starter på nytt, også i foto der avsløringen er ferdig
  await control.getByRole("button", { name: "Nullstill kåringen" }).click();
  await control.getByRole("button", { name: "Trykk igjen for å nullstille kåringen" }).click();
  await control.locator("#cResetMsg", { hasText: "Kåringen er nullstilt" }).waitFor();
  await screen.locator(".screen:not(.podiuming)").waitFor();
  await control.locator("#cTabs button", { hasText: "Foto" }).click();
  await control.locator("#cStat", { hasText: "Stemmingen i salen er ikke åpnet" }).waitFor();
  await control.getByRole("button", { name: "Klargjør for visning" }).click();
  await control.locator("#cStat", { hasText: "/3" }).waitFor();
  await control.getByRole("button", { name: "Åpne stemmingen" }).click();
  await control.locator("#cStat", { hasText: /Kode for salen: \d{3} \d{3}/ }).waitFor();
  assert.doesNotMatch(await control.textContent("#cStat"), new RegExp(`${code.slice(0, 3)} ${code.slice(3)}`), "ny kode for salen");

  await admin.goto(`${env.origin}/admin/logg`);
  const log = await admin.textContent("main");
  assert.match(log, /Startet avsløringen i Foto/);
  assert.match(log, /La inn stemmer for hånd i Film/);
  assert.match(log, /Nullstilte kåringen \(testmiljøet\)/);
});

test("storskjerm, kontroll og kommandoer krever admin", async () => {
  for (const path of ["/skjerm", "/kontroll", "/fjernkontroll", "/skjerm/qr.svg?k=123456"]) {
    assert.equal((await fetch(env.origin + path)).status, 403, path);
  }
  const res = await fetch(`${env.origin}/api/show`, { method: "POST", headers: { origin: env.origin, "content-type": "application/json" }, body: '{"action":"next"}' });
  assert.equal(res.status, 403);
  assert.equal((await fetch(`${env.origin}/api/show/reset`, { method: "POST", headers: { origin: env.origin } })).status, 403);
});

test("fullskjerm på mobil uten Fullscreen API (Safari på iPhone): storskjermen dekker vinduet", async () => {
  const ctx = await env.newContext({ ...ADMIN, ...MOBILE });
  try {
    // Safari på iPhone har ikke requestFullscreen for andre elementer enn video
    await ctx.addInitScript(() => {
      delete Element.prototype.requestFullscreen;
      delete Element.prototype.webkitRequestFullscreen;
    });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto(`${env.origin}/skjerm`);
    await page.getByRole("button", { name: "Fullskjerm" }).click();
    await page.locator("#screen.full").waitFor();
    assert.equal(await page.getAttribute("#sFull", "aria-pressed"), "true");
    const box = await page.locator("#screen").boundingBox();
    const vp = page.viewportSize();
    assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, vp.width, vp.height]);
    await page.getByRole("button", { name: "Fullskjerm" }).click();
    await page.locator("#screen:not(.full)").waitFor();
    assert.equal(await page.getAttribute("#sFull", "aria-pressed"), "false");
    assert.deepEqual(errors, []);
    assert.deepEqual(await cspViolations(page), []);
  } finally {
    await ctx.close();
  }
});
