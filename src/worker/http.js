// Felles hjelpere for svarene fra Workeren: hoder, JSON, HTML, omdirigering, informasjonskapsler og lesing av kroppen.
import { securityHeaders } from "../headers.js";
import { readLimited } from "./body.js";
import { phaseInstant } from "../time.js";

export function headers(env, extra = {}, opts = {}) {
  return { ...securityHeaders({ noindex: env.ENVIRONMENT !== "production", ...opts }), ...extra };
}

export function json(env, status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: headers(env, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra }),
  });
}

// HTML-sider. Sider med personlig innhold mellomlagres ikke.
export function htmlPage(env, request, body, { status = 200, cache = "no-store", turnstile = false, screen = false, extra = {} } = {}) {
  return new Response(request.method === "HEAD" ? null : body, {
    status,
    headers: headers(env, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache, ...extra }, { turnstile, screen }),
  });
}

export function redirect(env, location, extra = {}) {
  return new Response(null, { status: 303, headers: headers(env, { Location: location, "Cache-Control": "no-store", ...extra }) });
}

export function getCookie(request, name) {
  const all = request.headers.get("cookie") ?? "";
  for (const part of all.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

// Økten: HttpOnly, Secure og SameSite=Lax. Bare tilfeldige verdier i base64url godtas.
export function sessionCookie(value, maxAge) {
  return `sid=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

// Bare forespørsler fra egen side kan endre noe. Skjemaer og fetch sender alltid Origin ved POST.
export function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

export async function readJson(request, max) {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  if (type !== "application/json") return { error: 415 };
  const text = await readLimited(request, max);
  if (text === null) return { error: 413 };
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { error: 400 };
  }
}

export async function readForm(request, max) {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  if (type !== "application/x-www-form-urlencoded") return { error: 415 };
  const text = await readLimited(request, max);
  if (text === null) return { error: 413 };
  return { value: new URLSearchParams(text) };
}

export function clientIp(request) {
  return request.headers.get("cf-connecting-ip") ?? "";
}

// Testmodus brukes bare av ende-til-ende-testene: variabelen settes med --var av test/e2e/server.mjs og står aldri i
// wrangler.jsonc (bygget stopper hvis den gjør det), og den virker bare på 127.0.0.1 og localhost.
// Klokken for sider som avhenger av datoene i innstillingene. Den visuelle sammenligningen (test/visual/) setter
// X-Test-Now, så appen viser samme tidspunkt som prototypen. Gjelder bare i testmodus, som X-Test-Admin.
export function clock(env, request) {
  const t = testMode(env, request) ? Date.parse(request.headers.get("x-test-now") ?? "") : NaN;
  return Number.isFinite(t) ? t : Date.now();
}

// Tidspunktet fasene regnes fra: testfasen i testmiljøet (settings.testPhase, se loadSettings), ellers klokka
export function appNow(env, request, settings) {
  const t = phaseInstant(settings, settings?.testPhase);
  return Number.isFinite(t) ? t : clock(env, request);
}

export function testMode(env, request) {
  if (env.E2E_TEST_MODE !== "1") return false;
  const host = new URL(request.url).hostname;
  return host === "127.0.0.1" || host === "localhost";
}
