// Innsendingen fra start til slutt: innlogging med lenke på e-post, opplasting i deler med brudd underveis, «Mine
// bidrag», grensen per kategori, og godkjenningen. E-posten sendes ikke: wrangler dev skriver den i konsollen,
// og testen leser lenken derfra. Ferdig-kriteriet i fase 3 (2 GB fra mobil) dekkes her av en fil i tre deler med et
// brudd, og manuelt mot testmiljøet (docs/operations.md).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, watchErrors, cspViolations, axe, MOBILE, loginAs, waitForLoginLink, countLoginLinks, sentEmails, submitSections } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(() => env.close());

const MB = 1024 * 1024;
const login = (page, email, name) => loginAs(env, page, email, name);
const loginLink = (email, sent) => waitForLoginLink(env, email, sent);
const linkCount = () => countLoginLinks(env);
const emails = (to) => sentEmails(env).filter((e) => e.to === to).length;

test("innlogging, opplasting i tre deler med brudd, og godkjenning", async () => {
  const context = await env.newContext(MOBILE);
  try {
    const page = await context.newPage();
    const errors = watchErrors(page);
    await login(page, "deltaker@example.com", "Kari Testesen");
    assert.match(await page.textContent("main"), /Hei, Kari · deltaker@example\.com/);

    // Del 2 feiler første gang, som når mobilnettet faller ut. Skriptet prøver igjen.
    let failed = 0;
    await page.route(/\/api\/entries\/[0-9a-f-]+\/parts\/2$/, (route) => {
      if (route.request().method() === "PUT" && failed++ === 0) return route.abort("connectionreset");
      return route.continue();
    });

    // Film og foto sendes inn samtidig, hver i sin del av skjemaet (prototypen: én del per kategori)
    const size = 11 * MB + 12345; // tre deler på 5 MB
    await submitSections(env, page, {
      foto: { title: "Midnattssol", file: { name: "sol.png", mimeType: "image/png", buffer: Buffer.alloc(2000, 1) } },
      film: { title: "Over Kvitfjell", url: "https://youtu.be/abc123", file: { name: "kvitfjell.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(size, 7) } },
    });
    assert.match(await page.locator("#dMsg").textContent(), /^Takk! Bidragene i foto og film er lastet opp og venter på godkjenning\./);
    assert.equal(failed, 2, "del 2 ble sendt på nytt etter bruddet");
    assert.match(await page.textContent("#dMine"), /Midnattssol[\s\S]*Venter på godkjenning[\s\S]*Over Kvitfjell[\s\S]*Venter på godkjenning/);
    // Grensen er 1 per kategori: delene for foto og film er stengt, reels er åpen
    assert.equal(await page.locator('fieldset[data-dsec="film"]').evaluate((el) => el.disabled), true);
    assert.match(await page.locator('fieldset[data-dsec="film"] .dfull').textContent(), /Du har sendt inn et bidrag i film\. Trekk tilbake et som venter/);
    assert.equal(await page.locator('fieldset[data-dsec="reels"]').evaluate((el) => el.disabled), false);
    assert.deepEqual(await cspViolations(page), []);
    assert.deepEqual(errors.filter((e) => !/net::ERR_CONNECTION_RESET|Failed to load resource/.test(e)), []);

    // Grensen per kategori (1): et nytt bidrag i film avvises av serveren
    const res = await page.evaluate(async () => {
      const r = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "film", title: "To", url: "https://youtu.be/x", consent: true, file: { name: "a.mp4", type: "video/mp4", size: 10 } }),
      });
      return { status: r.status, body: await r.json() };
    });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /allerede sendt inn 1 bidrag/);

    // En administrator godkjenner (Access i drift, X-Test-Admin bare i testmodus)
    const admin = await env.newContext({ extraHTTPHeaders: { "x-test-admin": "admin@example.com" } });
    const ap = await admin.newPage();
    await ap.goto(`${env.origin}/admin/bidrag`);
    assert.match(await ap.textContent("main"), /Over Kvitfjell[\s\S]*Kari Testesen[\s\S]*Venter på godkjenning/);
    const download = await ap.request.get(env.origin + (await ap.getByRole("link", { name: /Last ned kvitfjell\.mp4/ }).getAttribute("href")));
    assert.equal((await download.body()).length, size, "filen er satt riktig sammen");
    const before = emails("deltaker@example.com");
    await ap.locator(".it", { hasText: "Over Kvitfjell" }).getByRole("button", { name: "Godkjenn" }).click();
    await ap.waitForURL(/ok=1/);
    await ap.goto(`${env.origin}/admin/bidrag?vis=godkjent`);
    assert.match(await ap.textContent("main"), /Godkjent\s+av admin@example\.com/);
    await admin.close();
    assert.ok(emails("deltaker@example.com") > before, "deltakeren fikk e-post om godkjenningen");

    await page.reload();
    assert.match(await page.textContent("main"), /Over Kvitfjell[\s\S]*Godkjent/);
  } finally {
    await context.close();
  }
});

test("avvisning krever begrunnelse, og deltakeren ser den", async () => {
  const context = await env.newContext();
  try {
    const page = await context.newPage();
    await login(page, "foto@example.com", "Ola Foto");
    // Sjekkene per del, med tekstene fra prototypen. Skjemaene åpnes med «Legg til …».
    await page.locator('[data-open="film"]').click();
    await page.getByRole("button", { name: "Send inn" }).click();
    assert.equal(await page.locator("#dMsg").textContent(), "Fyll ut minst én kategori.");
    // Meldingen står øverst: den rulles fram og får fokus, så den også ses på mobil
    assert.equal(await page.evaluate(() => { const r = document.getElementById("dMsg").getBoundingClientRect(); return document.activeElement.id === "dMsg" && r.top >= 0 && r.bottom <= innerHeight; }), true);
    await page.locator('fieldset[data-dsec="film"]').getByLabel("Tittel").fill("Uten lenke");
    await page.locator('[data-open="reels"]').click();
    await page.locator('fieldset[data-dsec="reels"]').getByLabel(/^Lenke/).fill("http://instagram.com/reel/x");
    await page.getByRole("button", { name: "Send inn" }).click();
    assert.deepEqual((await page.locator("#dMsg").innerText()).split("\n"), [
      "Film: legg inn lenken til YouTube (https://).",
      "Film: last opp originalfilen.",
      "Reels: skriv inn en tittel.",
      "Reels: lenken må starte med https://.",
      "Reels: last opp originalfilen.",
      "Du må godta reglene og personvernerklæringen.",
    ]);
    await page.reload();
    await submitSections(env, page, { foto: { title: "Lys over Hinnøya", file: { name: "lys.png", mimeType: "image/png", buffer: Buffer.alloc(2000, 1) } } });
    assert.match(await page.locator("#dMsg").textContent(), /^Takk! Bidraget er lastet opp og venter på godkjenning\./);

    const admin = await env.newContext({ extraHTTPHeaders: { "x-test-admin": "admin@example.com" } });
    const ap = await admin.newPage();
    await ap.goto(`${env.origin}/admin/bidrag`);
    const item = ap.locator(".it", { hasText: "Lys over Hinnøya" });
    await item.locator("summary", { hasText: "Avvis" }).click();
    await item.getByRole("button", { name: "Avvis", exact: true }).click();
    await ap.waitForURL(/feil=/);
    assert.match(await ap.textContent("main"), /Skriv en begrunnelse/);
    await ap.locator(".it", { hasText: "Lys over Hinnøya" }).getByLabel("Begrunnelse ved avvisning").fill("Bildet er tatt før 2027.");
    await ap.locator(".it", { hasText: "Lys over Hinnøya" }).getByRole("button", { name: "Avvis", exact: true }).click();
    await ap.waitForURL(/ok=1/);
    await admin.close();

    await page.goto(`${env.origin}/mine`);
    assert.match(await page.textContent("main"), /Avvist: Bildet er tatt før 2027\./);
  } finally {
    await context.close();
  }
});

test("utlogget under innsendingen gir en lenke til innloggingen, og «Trekk tilbake» krever to trykk", async () => {
  const context = await env.newContext(MOBILE);
  try {
    const page = await context.newPage();
    await login(page, "ute@example.com", "Ute Logget");
    const file = { name: "ute.png", mimeType: "image/png", buffer: Buffer.alloc(2000, 1) };
    await page.locator('[data-open="foto"]').click();
    const part = page.locator('fieldset[data-dsec="foto"]');
    await part.getByLabel("Tittel").fill("Skumring");
    await part.locator("#dFile-foto").setInputFiles(file);
    await page.getByLabel(/Jeg godtar/).check();
    const cookies = await context.cookies();
    await context.clearCookies();
    await page.getByRole("button", { name: "Send inn" }).click();
    await page.locator("#dMsg", { hasText: "Du er logget ut." }).waitFor();
    assert.equal(await page.locator("#dMsg a").getAttribute("href"), "/delta?neste=/mine");
    await context.addCookies(cookies);

    await submitSections(env, page, { foto: { title: "Skumring", file } });
    await page.getByRole("button", { name: "Trekk tilbake" }).click();
    await page.getByRole("button", { name: "Trykk igjen for å bekrefte" }).click();
    await page.waitForURL(/trukket/);
    assert.match(await page.locator("#dMsg").textContent(), /trukket tilbake/);
  } finally {
    await context.close();
  }
});

test("innloggingslenken virker bare én gang", async () => {
  const before = linkCount();
  const res = await fetch(`${env.origin}/logg-inn/epost`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: env.origin },
    body: new URLSearchParams({ name: "En", email: "en@example.com", "cf-turnstile-response": "test-pass" }),
  });
  assert.equal(res.status, 200);
  const link = await loginLink("en@example.com", before);
  const t = new URL(env.origin + link).searchParams.get("t");
  const post = () => fetch(`${env.origin}/logg-inn`, {
    method: "POST", redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: env.origin },
    body: new URLSearchParams({ t }),
  });
  const first = await post();
  assert.equal(first.status, 303);
  assert.match(first.headers.get("set-cookie"), /^sid=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await post()).status, 400, "andre gang avvises");
});

test("innlogging avvises uten Turnstile, fra annen opprinnelse og for robotfeltet", async () => {
  const send = (body, origin = env.origin) => fetch(`${env.origin}/logg-inn/epost`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin },
    body: new URLSearchParams(body),
  });
  const before = linkCount();
  assert.equal((await send({ name: "R", email: "r@example.com", "cf-turnstile-response": "feil" })).status, 403);
  assert.equal((await send({ name: "R", email: "r@example.com", "cf-turnstile-response": "test-pass" }, "https://evil.example")).status, 403);
  const bot = await send({ name: "R", email: "r@example.com", website: "spam", "cf-turnstile-response": "test-pass" });
  assert.equal(bot.status, 200, "roboten får samme svar");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(linkCount(), before, "ingen lenke sendt");
});

test("sider for innloggede sender videre til innlogging, og admin krever identitet", async () => {
  const mine = await fetch(`${env.origin}/mine`, { redirect: "manual" });
  assert.equal(mine.status, 303);
  assert.equal(mine.headers.get("location"), "/delta?neste=%2Fmine");
  assert.equal((await fetch(`${env.origin}/admin/bidrag`)).status, 403);
  const api = await fetch(`${env.origin}/api/entries`, { method: "POST", headers: { origin: env.origin, "content-type": "application/json" }, body: "{}" });
  assert.equal(api.status, 401);
});

for (const path of ["/delta"]) {
  test(`${path}: axe og ingen CSP-brudd`, async () => {
    assert.deepEqual(await axe(env, path), []);
    const context = await env.newContext();
    const page = await context.newPage();
    await page.goto(env.origin + path);
    assert.deepEqual(await cspViolations(page), []);
    await context.close();
  });
}

test("avbryt trekker tilbake bidraget, og en opplasting fortsetter fra «Mine bidrag»", async () => {
  const context = await env.newContext();
  try {
    const page = await context.newPage();
    const errors = watchErrors(page);
    await login(page, "reels@example.com", "Rita Reels");

    // Del 1 henger, så opplastingen kan avbrytes midt i
    let hold = true;
    await page.route(/\/api\/entries\/[0-9a-f-]+\/parts\/1$/, async (route) => {
      if (route.request().method() === "PUT" && hold) return; // svarer aldri
      return route.continue();
    });
    const reel = { name: "reel.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(3000, 5) };
    const part = page.locator('fieldset[data-dsec="reels"]');
    await page.locator('[data-open="reels"]').click();
    await part.getByLabel("Tittel").fill("Wingover");
    await part.getByLabel(/^Lenke/).fill("https://www.instagram.com/reel/abc/");
    await part.locator("#dFile-reels").setInputFiles(reel);
    await page.getByLabel(/Jeg godtar/).check();
    await page.getByRole("button", { name: "Send inn" }).click();
    await page.locator("#dUp").waitFor();
    assert.equal(await page.locator("#dUpName").textContent(), "reel.mp4");
    assert.match(await page.locator("#dUpNote").textContent(), /^Hold siden åpen til opplastingen er ferdig/);
    assert.equal(await part.evaluate((el) => el.disabled), true, "skjemaet er låst under opplastingen");
    await page.locator("#dUpCancel").click();
    await page.getByRole("button", { name: "Trykk igjen for å bekrefte" }).click();
    await page.locator("#dMsg", { hasText: "Opplastingen ble avbrutt. Ingenting er sendt inn." }).waitFor();
    await page.reload();
    assert.match(await page.textContent("#dMine"), /Du har ikke sendt inn noe ennå/, "bidraget er trukket tilbake");

    // Et bidrag som ikke er ferdig lastet opp (siden ble lukket), fortsetter med samme fil
    hold = false;
    const created = await page.evaluate(async () => {
      const r = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "reels", title: "Topptur", url: "https://www.instagram.com/reel/def/", consent: true, file: { name: "topp.mp4", type: "video/mp4", size: 3000 } }),
      });
      return r.json();
    });
    await page.reload();
    assert.match(await page.textContent("#dMine"), /Topptur[\s\S]*Ikke ferdig lastet opp/);
    await page.getByRole("link", { name: "Fortsett opplastingen" }).click();
    await page.waitForURL(`${env.origin}/mine?fortsett=${created.id}`);
    assert.match(await page.locator("#dResume").textContent(), /Velg den samme filen igjen for å fortsette opplastingen av «Topptur»/);
    assert.equal(await page.locator("fieldset.dsec").count(), 1);
    await page.locator("#dFile-reels").setInputFiles({ ...reel, name: "topp.mp4" });
    await page.getByRole("button", { name: "Fortsett opplastingen" }).click();
    await page.waitForURL(/\/mine\?sendt=reels/);
    assert.match(await page.textContent("#dMine"), /Topptur[\s\S]*Venter på godkjenning/);
    assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);
    assert.deepEqual(await cspViolations(page), []);

    // Innlogget side: axe, og «Logg ut» er en lenke i statusen som i prototypen
    assert.deepEqual(await axe(env, "/mine", { storageState: await context.storageState() }), []);
    await page.getByRole("link", { name: "Logg ut" }).click();
    await page.waitForURL(`${env.origin}/`);
    const out = await context.request.get(`${env.origin}/mine`, { maxRedirects: 0 });
    assert.equal(out.status(), 303, "logget ut");
  } finally {
    await context.close();
  }
});
