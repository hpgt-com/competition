// Workeren for konkurranse.hpgt.com. Statiske filer serveres av Workers static assets uten å kjøre denne koden
// (wrangler.jsonc: run_worker_first bare for /api/*), så de bruker ikke av døgnkvoten til Workers.
//
// Endepunktene:
//   GET|HEAD /api/health      at Workeren og databasen svarer (overvåking og røyktest etter publisering)
//   POST     /api/csp-report  rapporter om brudd på CSP-en. Bare direktivet og stien logges, aldri IP eller innhold.
//   GET|HEAD /regler          reglene for året, laget fra innstillingene (src/pages/rules.js)
//   GET|HEAD /personvern      personvernerklæringen, laget fra innstillingene (src/pages/privacy.js)
// Alt annet under /api/ gir 404, og feil metode gir 405 med Allow.
import { securityHeaders, CSP_REPORT_PATH } from "../headers.js";
import { readLimited } from "./body.js";
import { RateLimiter } from "./rate-limit.js";
import { page } from "../pages/html.js";
import { renderRules, rulesTitle } from "../pages/rules.js";
import { renderPrivacy, privacyTitle } from "../pages/privacy.js";
import { loadSettings } from "./settings-store.js";

const MAX_REPORT_BYTES = 8 * 1024;
const REPORT_TYPES = ["application/csp-report", "application/reports+json", "application/json"];
// 30 rapporter i minuttet per IP, bare i minnet
const reportLimit = new RateLimiter({ limit: 30, windowMs: 60_000 });

const ROUTES = {
  "/api/health": { GET: health, HEAD: health },
  [CSP_REPORT_PATH]: { POST: cspReport },
  "/regler": { GET: rulesPage, HEAD: rulesPage },
  "/personvern": { GET: privacyPage, HEAD: privacyPage },
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = ROUTES[url.pathname];
    if (!route) {
      if (url.pathname.startsWith("/api/")) return json(env, 404, { error: "not_found" });
      return env.ASSETS.fetch(request);
    }
    const handler = route[request.method];
    if (!handler) return json(env, 405, { error: "method" }, { Allow: Object.keys(route).join(", ") });
    try {
      return await handler(request, env, url);
    } catch (err) {
      // Bare typen feil, ikke meldingen: den kan inneholde data fra forespørselen
      console.error(JSON.stringify({ event: "error", path: url.pathname, type: err?.name ?? "Error" }));
      return json(env, 500, { error: "internal" });
    }
  },
};

async function health(request, env) {
  let db = false;
  try {
    db = (await env.DB.prepare("SELECT 1 AS ok").first("ok")) === 1;
  } catch {
    db = false;
  }
  const status = db ? 200 : 503;
  if (request.method === "HEAD") return new Response(null, { status, headers: headers(env, { "Cache-Control": "no-store" }) });
  return json(env, status, { ok: db }, { "Cache-Control": "no-store" });
}

async function rulesPage(request, env) {
  const { settings, groups } = await loadSettings(env);
  return htmlResponse(env, request, page({
    title: rulesTitle(settings),
    path: "/regler",
    description: "Reglene for foto- og videokonkurransen til Harstad Hang- og Paragliderklubb.",
    body: renderRules(settings, groups),
  }));
}

async function privacyPage(request, env) {
  const { settings } = await loadSettings(env);
  return htmlResponse(env, request, page({
    title: privacyTitle(settings),
    path: "/personvern",
    description: "Hvordan konkurransen behandler personopplysninger.",
    body: renderPrivacy(settings),
  }));
}

// Sidene mellomlagres kort, så en endring i innstillingene vises innen fem minutter
function htmlResponse(env, request, body) {
  return new Response(request.method === "HEAD" ? null : body, {
    status: 200,
    headers: headers(env, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" }),
  });
}

async function cspReport(request, env, url) {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!REPORT_TYPES.includes(type)) return json(env, 415, { error: "type" });
  const ip = request.headers.get("cf-connecting-ip") ?? "";
  if (!reportLimit.allow(ip)) return new Response(null, { status: 429, headers: headers(env) });
  const text = await readLimited(request, MAX_REPORT_BYTES);
  if (text === null) return json(env, 413, { error: "size" });
  for (const report of parseReports(text)) {
    console.log(JSON.stringify({ event: "csp", ...report, host: url.hostname }));
  }
  return new Response(null, { status: 204, headers: headers(env) });
}

// Gjør begge formatene (report-uri og Reporting API) om til { directive, path }. Bare stien til dokumentet tas med,
// uten spørrestreng, og bare hvis den er en vanlig sti. Ukjent innhold gir ingen rapport.
export function parseReports(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const items = Array.isArray(data) ? data.map((r) => r?.body) : [data?.["csp-report"]];
  const reports = [];
  for (const body of items.slice(0, 10)) {
    if (!body || typeof body !== "object") continue;
    const directive = String(body.effectiveDirective ?? body["effective-directive"] ?? body["violated-directive"] ?? "");
    const documentUrl = String(body.documentURL ?? body["document-uri"] ?? "");
    if (!/^[a-z-]{1,40}$/.test(directive)) continue;
    reports.push({ directive, path: safePath(documentUrl) });
  }
  return reports;
}

function safePath(value) {
  try {
    const path = new URL(value).pathname;
    return /^[\w\-./]{1,200}$/.test(path) ? path : "(ukjent)";
  } catch {
    return "(ukjent)";
  }
}

function headers(env, extra = {}) {
  return { ...securityHeaders({ noindex: env.ENVIRONMENT !== "production" }), ...extra };
}

function json(env, status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: headers(env, { "Content-Type": "application/json; charset=utf-8", ...extra }),
  });
}
