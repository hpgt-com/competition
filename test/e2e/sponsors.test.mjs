// Takk til juryen og sponsorene: logo, lenke og hvit bakgrunn under Admin › Premier, og skjermen med logoene på storskjermen
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, cspViolations, watchErrors } from "./helpers.mjs";

let env;
let admin;
const ADMIN = { extraHTTPHeaders: { "x-test-admin": "admin@example.com" } };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAADCAIAAAAhqtkfAAAAEklEQVR4nGP438CAFWEXxScBAFr6I+mS+81rAAAAAElFTkSuQmCC", "base64");
before(async () => {
  env = await setup();
  admin = await (await env.newContext(ADMIN)).newPage();
});
after(() => env.close());

test("sponsorene får logo og hvit bakgrunn i Admin › Premier og vises på storskjermen", async () => {
  // Sponsoren i parentes bak premien kommer med i listen, og en sponsor uten premie legges til
  await admin.goto(`${env.origin}/admin/premier`);
  await admin.locator("#p-foto-0").fill("Gavekort / Sponsor A");
  await admin.getByRole("button", { name: "Lagre premiene" }).click();
  await admin.waitForURL(/ok=1/);
  await admin.getByLabel("Sponsor uten premie").fill("Lille AS");
  await admin.getByRole("button", { name: "Legg til" }).click();
  await admin.waitForURL(/ok=1/);
  const rowA = admin.locator(".spl form[aria-label='Sponsor A']");
  await rowA.locator("small", { hasText: "Gavekort · Foto 1. plass" }).waitFor();
  await admin.locator(".spl form[aria-label='Lille AS'] small", { hasText: "Uten premie" }).waitFor();

  // SVG avvises, også med feil filtype oppgitt
  await rowA.getByLabel("Logo for Sponsor A").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') });
  await rowA.getByRole("button", { name: "Lagre" }).click();
  await admin.waitForURL(/feil=/);
  await admin.getByText("Logoen må være PNG, JPEG eller WebP").waitFor();

  // Ekte PNG med lenke og hvit bakgrunn
  await rowA.getByLabel("Logo for Sponsor A").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await rowA.getByLabel("Lenke").fill("https://sponsor-a.example");
  await rowA.getByLabel("Hvit bakgrunn").check();
  await rowA.getByRole("button", { name: "Lagre" }).click();
  await admin.waitForURL(/ok=1/);
  await rowA.locator(".lgb.wb img").waitFor();
  assert.equal(await rowA.getByLabel("Lenke").inputValue(), "https://sponsor-a.example");
  assert.ok(await rowA.getByLabel("Hvit bakgrunn").isChecked());
  const src = await rowA.locator(".lgb img").getAttribute("src");
  assert.match(src, /^\/skjerm\/sponsor\/[0-9a-f-]{36}$/);

  // Logoen krever admin
  const anon = await (await env.newContext()).newPage();
  const res = await anon.request.get(`${env.origin}${src}`, { maxRedirects: 0 });
  assert.notEqual(res.status(), 200);
  await anon.context().close();

  // Jurygruppen får logo under Admin › Jury
  await admin.goto(`${env.origin}/admin/jury`);
  const gform = admin.locator("form", { has: admin.getByRole("button", { name: "Legg til gruppen" }) });
  await gform.getByLabel("Navn på jurygruppen").fill("Fotojuryen");
  await gform.getByLabel(/^E-post/).fill("jury@example.com");
  await gform.getByLabel(/^Medlemmer/).fill("Kari");
  await gform.getByRole("button", { name: "Legg til gruppen" }).click();
  await admin.waitForURL(/ok=1/);
  const jrow = admin.locator("#jurylogo form[aria-label='Logo for Fotojuryen']");
  await jrow.getByLabel("Logo for Fotojuryen").setInputFiles({ name: "j.png", mimeType: "image/png", buffer: PNG });
  await jrow.getByRole("button", { name: "Lagre" }).click();
  await admin.waitForURL(/ok=1/);
  await jrow.locator(".lgb:not(.wb) img").waitFor();

  // Storskjermen: T viser og skjuler takkeskjermen, med logoen og navnet til den uten logo
  const screen = await (await env.newContext({ ...ADMIN, viewport: { width: 1280, height: 800 } })).newPage();
  const errors = watchErrors(screen);
  await screen.goto(`${env.origin}/skjerm`);
  await screen.locator("#sNext").waitFor();
  await screen.keyboard.press("t");
  await screen.locator(".screen.thanking").waitFor();
  await screen.locator("#thGrid .lg.wb img[alt='Sponsor A']").waitFor();
  assert.ok(await screen.locator("#thGrid .lg.wb img").evaluate((img) => img.complete && img.naturalWidth === 8), "logoen er lastet");
  assert.equal(await screen.locator("#thGrid .lg:not(.wb) span").textContent(), "Lille AS");
  await screen.locator("#thJury .lg:not(.wb) img[alt='Fotojuryen']").waitFor();
  assert.equal(await screen.textContent("#thanks h2"), "Takk til juryen og sponsorene");
  assert.ok(await screen.locator("#thanks").isVisible());
  assert.ok(!(await screen.locator("#sBoard").isVisible()) && !(await screen.locator("#sOpen").isVisible()));
  await screen.keyboard.press("t");
  await screen.locator(".screen:not(.thanking)").waitFor();
  // Midt i kåringen tar Neste bort takkeskjermen, som pausen, og pausen vises over den
  await screen.keyboard.press("t");
  await screen.locator(".screen.thanking").waitFor();
  await screen.keyboard.press("b");
  await screen.locator(".screen.pausing:not(.thanking)").waitFor();
  await screen.keyboard.press("b");
  await screen.locator(".screen.thanking").waitFor();
  await screen.keyboard.press("ArrowRight");
  await screen.locator(".screen:not(.thanking)").waitFor();
  assert.deepEqual(await cspViolations(screen), []);
  assert.deepEqual(errors, []);

  // Sponsoren uten premie kan fjernes, og endringene står i loggen
  await admin.goto(`${env.origin}/admin/premier`);
  await admin.locator(".spl li", { has: admin.locator("form[aria-label='Lille AS']") }).getByRole("button", { name: "Fjern Lille AS" }).click();
  await admin.waitForURL(/ok=1/);
  assert.equal(await admin.locator(".spl form[aria-label='Lille AS']").count(), 0);
  await admin.goto(`${env.origin}/admin/logg`);
  assert.match(await admin.textContent("main"), /Viste takk til juryen og sponsorene/);
});
