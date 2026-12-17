// Felles oppsett for ende-til-ende-testene: appen fra server.mjs og Chromium fra Playwright. Alle andre verter
// blokkeres, så testene trenger ikke nett. CHROMIUM_PATH: en Chromium eller Chrome som allerede er installert (på GitHubs
// runnere /usr/bin/google-chrome), så ingen nettleser lastes ned.
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium, devices } from "playwright";
import { startServer } from "./server.mjs";

export const DESKTOP = { viewport: { width: 1280, height: 900 } };
export const MOBILE = { ...devices["Pixel 7"] };
// WCAG 1.4.10: siden skal virke på 320 px uten vannrett rulling
export const NARROW = { viewport: { width: 320, height: 640 } };

const axeSource = await readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

export async function setup(options = {}) {
  const server = await startServer(options);
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ["--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  const { origin } = server;

  // Ny kontekst der alt utenfor appen blokkeres, og CSP-brudd (også Trusted Types) samles i window.__cspViolations
  const newContext = async (options = {}) => {
    const context = await browser.newContext({ ...DESKTOP, ...options });
    context.blocked = [];
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (new URL(url).origin === origin) return route.continue();
      context.blocked.push(url);
      return route.abort("blockedbyclient");
    });
    await context.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener(
        "securitypolicyviolation",
        (e) => window.__cspViolations.push({ directive: e.effectiveDirective, blocked: e.blockedURI, sample: e.sample }),
        true,
      );
    });
    return context;
  };

  const close = async () => {
    await browser.close();
    await server.close();
  };
  return { origin, browser, newContext, close, output: server.output, sql: server.sql };
}

// Feil i skriptene og i konsollen. Svar med feilstatus som testen venter (som 404-siden), sendes inn i expected.
export function watchErrors(page, expected = []) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const at = msg.location().url;
    if (page.context().blocked?.includes(at)) return;
    if (/status of [45]\d\d/.test(msg.text()) && expected.includes(new URL(at).pathname)) return;
    errors.push(`console: ${msg.text()} (${at})`);
  });
  return errors;
}

export const cspViolations = (page) => page.evaluate(() => window.__cspViolations);

// axe i en egen kontekst med bypassCSP, fordi axe settes inn utenfra. CSP-en testes i de andre kontekstene.
export async function axe(env, path, options = {}) {
  const context = await env.browser.newContext({ ...DESKTOP, ...options, bypassCSP: true });
  try {
    const page = await context.newPage();
    await page.goto(env.origin + path, { waitUntil: "load" });
    await page.evaluate(axeSource);
    const { violations } = await page.evaluate(() =>
      window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
        resultTypes: ["violations"],
      }),
    );
    return violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
  } finally {
    await context.close();
  }
}

// E-postene som er «sendt»: wrangler dev skriver mottaker i konsollen og teksten til en fil
export function sentEmails(env) {
  return [...env.output().matchAll(/send_email binding called[\s\S]*?\nTo: (\S+)[\s\S]*?\nText: (\S+\.txt)/g)].map((m) => ({
    to: m[1],
    text: readFileSync(m[2], "utf8"),
  }));
}
const loginEmails = (env) => sentEmails(env).filter((e) => /\/logg-inn\?t=/.test(e.text));
export const countLoginLinks = (env) => loginEmails(env).length;

export async function waitForLoginLink(env, email, sent) {
  for (let i = 0; i < 50; i++) {
    const links = loginEmails(env);
    if (links.length > sent) {
      const last = links.at(-1);
      if (last.to !== email) throw new Error(`lenken gikk til ${last.to}, ikke ${email}`);
      return last.text.match(/\/logg-inn\?t=[A-Za-z0-9_-]{43}(?:&neste=\S*)?/)[0];
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`fant ingen innloggingslenke til ${email}`);
}

// Logger inn i nettleseren med lenken fra e-posten. start: siden som krever innlogging.
export async function loginAs(env, page, email, name, start = "/delta") {
  const before = countLoginLinks(env);
  await page.goto(env.origin + start);
  await page.getByLabel("Navn").fill(name);
  await page.getByLabel("E-post").fill(email);
  await page.getByRole("button", { name: "Send innloggingslenke" }).click();
  await page.getByRole("heading", { name: "Sjekk e-posten" }).waitFor();
  await page.goto(env.origin + (await waitForLoginLink(env, email, before)));
  await page.getByRole("button", { name: "Logg inn" }).click();
  await page.waitForLoadState("load");
}

// Fyller ut delene i «Send inn bidrag» (én per kategori, som i prototypen) og sender inn. sections: { foto: { title,
// url?, file }, film: …, reels: … }. Venter til siden er lastet på nytt med takken.
export async function submitSections(env, page, sections, { timeout = 30_000 } = {}) {
  if (!page.url().endsWith("/mine")) await page.goto(`${env.origin}/mine`);
  for (const [cat, s] of Object.entries(sections)) {
    const part = page.locator(`fieldset[data-dsec="${cat}"]`);
    // Hver kategori har en plass i «Mine bidrag». Skjemaet åpnes med «Legg til …» (reference/design-2027).
    if (await part.isHidden()) await page.locator(`[data-open="${cat}"]`).click();
    await part.getByLabel("Tittel").fill(s.title);
    if (s.url) await part.getByLabel(/^Lenke/).fill(s.url);
    await part.locator(`#dFile-${cat}`).setInputFiles(s.file);
  }
  await page.getByLabel(/Jeg godtar/).check();
  await page.getByRole("button", { name: "Send inn" }).click();
  await page.waitForURL(/\/mine\?sendt=/, { timeout });
}
