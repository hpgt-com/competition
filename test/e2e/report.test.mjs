// «Meld fra»: skjemaet blir en sak i form-submissions. I testmodus skriver Workeren saken til konsollen i stedet for å
// sende den til GitHub, og testen leser den derfra (som e-postene).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, watchErrors, cspViolations } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(() => env.close());

const issues = () => [...env.output().matchAll(/report-issue (\{.*\})/g)].map((m) => JSON.parse(m[1]));

test("lenken i bunnen fyller ut siden, og meldingen blir en sak", async () => {
  const context = await env.newContext();
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(`${env.origin}/regler`);
  await page.getByRole("link", { name: /Meld fra om feil/ }).click();
  await page.waitForURL(/\/meld-fra\?side=\/regler$/);
  assert.equal(await page.getByLabel(/Hvilken side gjelder det/).inputValue(), "/regler");

  await page.getByRole("radio", { name: "Sikkerhetsproblem" }).check();
  await page.getByLabel("Hva vil du melde?").fill("Skjemaet viser <b>HTML</b>\n```\nog mer");
  await page.getByLabel(/E-post, hvis du vil ha svar/).fill("melder@example.com");
  const before = issues().length;
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByRole("heading", { name: "Takk" }).waitFor();
  await assert.doesNotReject(async () => {
    for (let i = 0; i < 50 && issues().length === before; i++) await new Promise((r) => setTimeout(r, 100));
  });
  const issue = issues().at(-1);
  assert.equal(issue.title, "Konkurranse – Sikkerhet på /regler: Skjemaet viser <b>HTML</b> ``` og mer");
  assert.deepEqual(issue.labels, ["konkurranse"]);
  assert.match(issue.body, /\*\*Svar til:\*\* melder@example\.com/);
  assert.match(issue.body, /```text\nSkjemaet viser <b>HTML<\/b>\nˋˋˋ\nog mer\n```/, "meldingen kan ikke lukke kodeblokken");
  assert.deepEqual(await cspViolations(page), []);
  assert.deepEqual(errors, []);
  await context.close();
});

test("feil i skjemaet gir melding og beholder teksten, og roboter får svar uten sak", async () => {
  const context = await env.newContext();
  const page = await context.newPage();
  await page.goto(`${env.origin}/meld-fra?side=javascript:alert(1)`);
  assert.equal(await page.getByLabel(/Hvilken side gjelder det/).inputValue(), "", "bare stier fylles ut");
  await page.getByLabel("Hva vil du melde?").fill("Hei der");
  await page.getByLabel(/E-post, hvis du vil ha svar/).evaluate((el) => { el.type = "text"; el.value = "ikke-epost"; });
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByRole("alert").waitFor();
  assert.match(await page.getByRole("alert").textContent(), /gyldig e-postadresse/);
  assert.equal(await page.getByLabel("Hva vil du melde?").inputValue(), "Hei der");

  const before = issues().length;
  const res = await context.request.post(`${env.origin}/meld-fra`, {
    headers: { origin: env.origin },
    form: { type: "feil", melding: "Kjøp billig nå", website: "https://spam.example", "cf-turnstile-response": "test-pass" },
  });
  assert.equal(res.status(), 200);
  assert.match(await res.text(), /Takk/);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(issues().length, before, "ingen sak fra roboten");

  const foreign = await context.request.post(`${env.origin}/meld-fra`, { headers: { origin: "https://evil.example" }, form: { type: "feil", melding: "Hei der" } });
  assert.equal(foreign.status(), 403);
  await context.close();
});
