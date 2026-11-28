// Innsendingen fra start til slutt: innlogging med lenke på e-post, opplasting i deler med brudd underveis, «Mine
// bidrag», grensen per kategori, og styrets godkjenning. E-posten sendes ikke: wrangler dev skriver den i konsollen,
// og testen leser lenken derfra. Ferdig-kriteriet i fase 3 (2 GB fra mobil) dekkes her av en fil i tre deler med et
// brudd, og manuelt mot testmiljøet (docs/operations.md).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setup, watchErrors, cspViolations, axe, MOBILE } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(() => env.close());

const MB = 1024 * 1024;

// E-postene som er «sendt»: wrangler dev skriver mottaker i konsollen og teksten til en fil
function sentEmails() {
  const out = env.output();
  return [...out.matchAll(/send_email binding called[\s\S]*?\nTo: (\S+)[\s\S]*?\nText: (\S+\.txt)/g)].map((m) => ({
    to: m[1],
    text: readFileSync(m[2], "utf8"),
  }));
}
const emails = (to) => sentEmails().filter((e) => e.to === to).length;
const linkCount = () => sentEmails().filter((e) => /\/logg-inn\?t=/.test(e.text)).length;

async function loginLink(email, sent) {
  for (let i = 0; i < 50; i++) {
    const links = sentEmails().filter((e) => /\/logg-inn\?t=/.test(e.text));
    if (links.length > sent) {
      const last = links.at(-1);
      assert.equal(last.to, email);
      return last.text.match(/\/logg-inn\?t=[A-Za-z0-9_-]{43}(?:&neste=[^\s]*)?/)[0];
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`fant ingen innloggingslenke til ${email}`);
}

async function login(page, email, name) {
  const before = linkCount();
  await page.goto(`${env.origin}/delta`);
  await page.getByLabel("Navn").fill(name);
  await page.getByLabel("E-post").fill(email);
  await page.getByRole("button", { name: "Send innloggingslenke" }).click();
  await page.getByRole("heading", { name: "Sjekk e-posten" }).waitFor();
  const link = await loginLink(email, before);
  await page.goto(env.origin + link);
  await page.getByRole("button", { name: "Logg inn" }).click();
  await page.getByRole("heading", { name: "Mine bidrag" }).waitFor();
}

test("innlogging, opplasting i tre deler med brudd, og godkjenning", async () => {
  const context = await env.newContext(MOBILE);
  try {
    const page = await context.newPage();
    const errors = watchErrors(page);
    await login(page, "deltaker@example.com", "Kari Testesen");
    assert.match(await page.textContent("main"), /Kari Testesen \(deltaker@example\.com\)/);

    // Del 2 feiler første gang, som når mobilnettet faller ut. Skriptet prøver igjen.
    let failed = 0;
    await page.route(/\/api\/entries\/[0-9a-f-]+\/parts\/2$/, (route) => {
      if (route.request().method() === "PUT" && failed++ === 0) return route.abort("connectionreset");
      return route.continue();
    });

    await page.getByRole("link", { name: "Send inn et bidrag" }).click();
    await page.getByRole("radio", { name: /^Film/ }).check();
    await page.getByLabel("Tittel").fill("Over Kvitfjell");
    await page.getByLabel(/Lenke til YouTube/).fill("https://youtu.be/abc123");
    const size = 11 * MB + 12345; // tre deler på 5 MB
    await page.getByLabel("Fil", { exact: true }).setInputFiles({ name: "kvitfjell.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(size, 7) });
    await page.getByLabel(/Jeg har lest og godtar/).check();
    await page.getByRole("button", { name: "Send inn" }).click();
    await page.waitForURL(/\/mine\?sendt/, { timeout: 30_000 });
    assert.equal(failed, 2, "del 2 ble sendt på nytt etter bruddet");
    assert.match(await page.textContent("main"), /Over Kvitfjell[\s\S]*Venter på godkjenning/);
    assert.deepEqual(await cspViolations(page), []);
    assert.deepEqual(errors.filter((e) => !/net::ERR_CONNECTION_RESET|Failed to load resource/.test(e)), []);

    // Grensen per kategori (1): et nytt bidrag i film avvises av serveren
    const res = await page.evaluate(async () => {
      const r = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "film", title: "To", consent: true, file: { name: "a.mp4", type: "video/mp4", size: 10 } }),
      });
      return { status: r.status, body: await r.json() };
    });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /allerede sendt inn 1 bidrag/);

    // Styret godkjenner (Access i drift, X-Test-Admin bare i testmodus)
    const admin = await env.newContext({ extraHTTPHeaders: { "x-test-admin": "styret@example.com" } });
    const ap = await admin.newPage();
    await ap.goto(`${env.origin}/admin/bidrag`);
    assert.match(await ap.textContent("main"), /Over Kvitfjell[\s\S]*Kari Testesen[\s\S]*Venter på godkjenning/);
    const download = await ap.request.get(env.origin + (await ap.getByRole("link", { name: /Last ned kvitfjell\.mp4/ }).getAttribute("href")));
    assert.equal((await download.body()).length, size, "filen er satt riktig sammen");
    const before = emails("deltaker@example.com");
    await ap.getByRole("button", { name: "Godkjenn" }).click();
    await ap.waitForURL(/ok=1/);
    assert.match(await ap.textContent("main"), /Godkjent\s+av styret@example\.com/);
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
    await page.goto(`${env.origin}/send-inn`);
    await page.getByRole("radio", { name: /^Foto/ }).check();
    await page.getByLabel("Tittel").fill("Lys over Hinnøya");
    await page.getByLabel("Fil", { exact: true }).setInputFiles({ name: "lys.png", mimeType: "image/png", buffer: Buffer.alloc(2000, 1) });
    await page.getByLabel(/Jeg har lest og godtar/).check();
    await page.getByRole("button", { name: "Send inn" }).click();
    await page.waitForURL(/\/mine\?sendt/);

    const admin = await env.newContext({ extraHTTPHeaders: { "x-test-admin": "styret@example.com" } });
    const ap = await admin.newPage();
    await ap.goto(`${env.origin}/admin/bidrag`);
    const item = ap.locator("li", { hasText: "Lys over Hinnøya" });
    await item.getByRole("button", { name: "Avvis" }).click();
    await ap.waitForURL(/feil=/);
    assert.match(await ap.textContent("main"), /Skriv en begrunnelse/);
    await ap.locator("li", { hasText: "Lys over Hinnøya" }).getByLabel("Begrunnelse ved avvisning").fill("Bildet er tatt før 2027.");
    await ap.locator("li", { hasText: "Lys over Hinnøya" }).getByRole("button", { name: "Avvis" }).click();
    await ap.waitForURL(/ok=1/);
    await admin.close();

    await page.goto(`${env.origin}/mine`);
    assert.match(await page.textContent("main"), /Avvist[\s\S]*Begrunnelse: Bildet er tatt før 2027\./);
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
