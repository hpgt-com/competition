// Workeren for konkurranse.hpgt.com. Statiske filer serveres av Workers static assets uten å kjøre denne koden.
// Workeren kjører bare for stiene i run_worker_first i wrangler.jsonc, og hver rute står i ROUTES under med metodene
// den tar imot. Feil metode gir 405 med Allow, og ukjent sti under /api/ gir 404.
//
// Alle forespørsler som endrer noe, krever Origin fra egen side (sameOrigin) og en kropp med tak.
import { CSP_REPORT_PATH } from "../headers.js";
import { readLimited } from "./body.js";
import { RateLimiter } from "./rate-limit.js";
import { page, html } from "../pages/html.js";
import { renderRules, rulesTitle } from "../pages/rules.js";
import { renderPrivacy, privacyTitle } from "../pages/privacy.js";
import { renderLogin, renderLinkSent, renderConfirmLogin, renderLoginFailed, renderMine, renderSubmit } from "../pages/participant.js";
import { renderAdminEntries } from "../pages/admin.js";
import { loadSettings } from "./settings-store.js";
import { json, htmlPage, redirect, sameOrigin, readJson, readForm, sessionCookie, testMode, headers } from "./http.js";
import {
  normalizeEmail, cleanName, verifyTurnstile, requestLoginLink, consumeLoginToken, createSession, currentUser, endSession,
  SESSION_TTL_S, TOKEN_RE,
} from "./auth.js";
import { accessIdentity } from "./access.js";
import {
  validateNewEntry, activeCount, createEntry, getOwnEntry, uploadedParts, uploadPart, completeUpload, withdrawEntry,
  listOwnEntries, listAllEntries, decideEntry, getEntryForAdmin, deadlinePassed,
} from "./entries.js";

const MAX_REPORT_BYTES = 8 * 1024;
const REPORT_TYPES = ["application/csp-report", "application/reports+json", "application/json"];
const reportLimit = new RateLimiter({ limit: 30, windowMs: 60_000 });

// [sti eller mønster, { METODE: handler }]. Mønstrene gir params til handleren.
const ROUTES = [
  ["/api/health", { GET: health, HEAD: health }],
  [CSP_REPORT_PATH, { POST: cspReport }],
  ["/regler", { GET: rulesPage, HEAD: rulesPage }],
  ["/personvern", { GET: privacyPage, HEAD: privacyPage }],
  ["/delta", { GET: loginPage }],
  ["/logg-inn/epost", { POST: loginRequest }],
  ["/logg-inn", { GET: loginConfirm, POST: loginVerify }],
  ["/logg-ut", { POST: logout }],
  ["/mine", { GET: minePage }],
  [/^\/mine\/([0-9a-f-]{36})\/trekk$/, { POST: withdrawForm }],
  ["/send-inn", { GET: submitPage }],
  ["/api/entries", { POST: apiCreateEntry }],
  [/^\/api\/entries\/([0-9a-f-]{36})\/parts$/, { GET: apiListParts }],
  [/^\/api\/entries\/([0-9a-f-]{36})\/parts\/(\d{1,5})$/, { PUT: apiUploadPart }],
  [/^\/api\/entries\/([0-9a-f-]{36})\/complete$/, { POST: apiComplete }],
  ["/admin", { GET: (req, env) => redirect(env, "/admin/bidrag") }],
  ["/admin/bidrag", { GET: adminEntries }],
  [/^\/admin\/bidrag\/([0-9a-f-]{36})$/, { POST: adminDecide }],
  [/^\/admin\/bidrag\/([0-9a-f-]{36})\/fil$/, { GET: adminFile }],
];

function match(pathname) {
  for (const [pattern, methods] of ROUTES) {
    if (typeof pattern === "string" ? pattern === pathname : pattern.test(pathname)) {
      const params = typeof pattern === "string" ? [] : pattern.exec(pathname).slice(1);
      return { methods, params };
    }
  }
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = match(url.pathname);
    if (!route) {
      if (url.pathname.startsWith("/api/")) return json(env, 404, { error: "not_found" });
      return env.ASSETS.fetch(request);
    }
    const handler = route.methods[request.method];
    if (!handler) return json(env, 405, { error: "method" }, { Allow: Object.keys(route.methods).join(", ") });
    try {
      return await handler(request, env, ...route.params);
    } catch (err) {
      // Bare typen feil, ikke meldingen: den kan inneholde data fra forespørselen
      console.error(JSON.stringify({ event: "error", path: url.pathname, type: err?.name ?? "Error" }));
      return json(env, 500, { error: "internal" });
    }
  },
};

const view = (env, request, title, body, opts = {}) =>
  htmlPage(env, request, page({ title, body, path: opts.path ?? new URL(request.url).pathname, noindex: opts.noindex }), opts);

// ---- Drift ----

async function health(request, env) {
  let db = false;
  try {
    db = (await env.DB.prepare("SELECT 1 AS ok").first("ok")) === 1;
  } catch {
    db = false;
  }
  const status = db ? 200 : 503;
  if (request.method === "HEAD") return new Response(null, { status, headers: headers(env, { "Cache-Control": "no-store" }) });
  return json(env, status, { ok: db });
}

async function cspReport(request, env, url = new URL(request.url)) {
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

// ---- Regler og personvern ----

async function rulesPage(request, env) {
  const { settings, groups } = await loadSettings(env);
  return view(env, request, rulesTitle(settings), renderRules(settings, groups), { cache: "public, max-age=300" });
}

async function privacyPage(request, env) {
  const { settings } = await loadSettings(env);
  return view(env, request, privacyTitle(settings), renderPrivacy(settings), { cache: "public, max-age=300" });
}

// ---- Innlogging ----

// Bare stier på egen side kan være mål etter innloggingen
const safeNext = (v) => (typeof v === "string" && /^\/[a-z0-9\-/]{0,60}$/.test(v) && !v.startsWith("//") ? v : "/mine");

async function loginPage(request, env) {
  if (await currentUser(env, request)) return redirect(env, "/mine");
  const { settings } = await loadSettings(env);
  const next = safeNext(new URL(request.url).searchParams.get("neste"));
  return view(env, request, "Logg inn", renderLogin(settings, {
    sitekey: env.TURNSTILE_SITEKEY ?? "",
    testToken: testMode(env, request) ? "test-pass" : null,
    next,
    closed: deadlinePassed(settings),
  }), { turnstile: true, path: "/delta" });
}

async function loginRequest(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const form = await readForm(request, 4096);
  if (form.error) return json(env, form.error, { error: "body" });
  const f = form.value;
  const { settings } = await loadSettings(env);
  const retry = (text, status = 400) =>
    view(env, request, "Logg inn", renderLogin(settings, {
      sitekey: env.TURNSTILE_SITEKEY ?? "",
      testToken: testMode(env, request) ? "test-pass" : null,
      next: safeNext(f.get("neste")),
      msg: { kind: "error", text },
      closed: deadlinePassed(settings),
    }), { status, turnstile: true, path: "/delta" });
  // Feltet «website» er skjult for mennesker. Er det fylt ut, er det en robot: svar som om alt gikk bra.
  const email = normalizeEmail(f.get("email"));
  if (f.get("website")) return view(env, request, "Sjekk e-posten", renderLinkSent(email ?? ""), { path: "/delta" });
  const name = cleanName(f.get("name"));
  if (!email) return retry("Skriv en gyldig e-postadresse.");
  if (!name) return retry("Skriv navnet ditt.");
  if (!(await verifyTurnstile(env, request, f.get("cf-turnstile-response"), "login"))) return retry("Vi kunne ikke bekrefte at du er et menneske. Prøv igjen.", 403);
  const result = await requestLoginLink(env, request, { email, name, next: safeNext(f.get("neste")) });
  if (result.error === "limit") return retry("Du har bedt om mange lenker. Vent litt og prøv igjen.", 429);
  return view(env, request, "Sjekk e-posten", renderLinkSent(email), { path: "/delta" });
}

async function loginConfirm(request, env) {
  const params = new URL(request.url).searchParams;
  const token = params.get("t") ?? "";
  if (!TOKEN_RE.test(token)) return view(env, request, "Logg inn", renderLoginFailed(), { status: 400, path: "/delta" });
  // Tokenet står i adressen. Referrer-Policy (strict-origin-when-cross-origin) sender aldri adressen til andre sider,
  // og siden har ingen lenker ut. no-referrer ville fått nettleseren til å sende «Origin: null» med skjemaet.
  return view(env, request, "Logg inn", renderConfirmLogin(token, safeNext(params.get("neste"))), { path: "/delta", noindex: true });
}

async function loginVerify(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const form = await readForm(request, 2048);
  if (form.error) return json(env, form.error, { error: "body" });
  const result = await consumeLoginToken(env, form.value.get("t"));
  if (!result) return view(env, request, "Logg inn", renderLoginFailed(), { status: 400, path: "/delta" });
  const sid = await createSession(env, result.userId);
  return redirect(env, safeNext(form.value.get("neste")), { "Set-Cookie": sessionCookie(sid, SESSION_TTL_S) });
}

async function logout(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  await endSession(env, request);
  return redirect(env, "/", { "Set-Cookie": sessionCookie("", 0) });
}

// ---- Deltakerne ----

async function requireUser(request, env) {
  const user = await currentUser(env, request);
  if (!user) return { response: redirect(env, `/delta?neste=${encodeURIComponent(new URL(request.url).pathname)}`) };
  return { user };
}

async function minePage(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const p = new URL(request.url).searchParams;
  const msg = p.has("sendt") ? { kind: "ok", text: "Takk! Bidraget er lastet opp og venter på godkjenning." }
    : p.has("trukket") ? { kind: "ok", text: "Bidraget er trukket tilbake." } : null;
  return view(env, request, "Mine bidrag", renderMine(settings, user, await listOwnEntries(env, user), { closed: deadlinePassed(settings), msg }));
}

async function submitPage(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const counts = {};
  for (const id of ["foto", "film", "reels"]) counts[id] = await activeCount(env, user.id, id);
  const resume = new URL(request.url).searchParams.get("fortsett");
  return view(env, request, "Send inn bidrag", renderSubmit(settings, {
    closed: deadlinePassed(settings),
    counts,
    resume: /^[0-9a-f-]{36}$/.test(resume ?? "") ? resume : null,
  }));
}

async function withdrawForm(request, env, id) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const entry = await getOwnEntry(env, user, id);
  if (!entry) return redirect(env, "/mine");
  await withdrawEntry(env, user, entry);
  return redirect(env, "/mine?trukket");
}

// API for opplastingen. Svarer med JSON. Forespørsler som endrer noe, må komme fra egen side. GET sender ikke Origin,
// men leser bare egne data, og informasjonskapselen (SameSite=Lax) følger ikke med fra andre sider i fetch.
async function apiUser(request, env) {
  if (request.method !== "GET" && !sameOrigin(request)) return { response: json(env, 403, { error: "origin" }) };
  const user = await currentUser(env, request);
  if (!user) return { response: json(env, 401, { error: "Du er ikke logget inn" }) };
  return { user };
}

async function apiCreateEntry(request, env) {
  const { user, response } = await apiUser(request, env);
  if (response) return response;
  const body = await readJson(request, 8192);
  if (body.error) return json(env, body.error, { error: "Ugyldig forespørsel" });
  const { settings } = await loadSettings(env);
  if (deadlinePassed(settings)) return json(env, 409, { error: "Fristen for innsending har gått ut" });
  const checked = validateNewEntry(body.value, settings);
  if (checked.error) return json(env, 400, { error: checked.error });
  if ((await activeCount(env, user.id, checked.entry.category)) >= settings.maxPerCat) {
    return json(env, 409, { error: `Du har allerede sendt inn ${settings.maxPerCat} bidrag i denne kategorien` });
  }
  return json(env, 201, await createEntry(env, user, checked.entry, settings));
}

async function ownUploading(request, env, id) {
  const { user, response } = await apiUser(request, env);
  if (response) return { response };
  const entry = await getOwnEntry(env, user, id);
  if (!entry) return { response: json(env, 404, { error: "Fant ikke bidraget" }) };
  if (entry.status !== "uploading") return { response: json(env, 409, { error: "Bidraget er allerede lastet opp" }) };
  const { settings } = await loadSettings(env);
  if (deadlinePassed(settings)) return { response: json(env, 409, { error: "Fristen for innsending har gått ut" }) };
  return { user, entry };
}

async function apiListParts(request, env, id) {
  const { user, response } = await apiUser(request, env);
  if (response) return response;
  const entry = await getOwnEntry(env, user, id);
  if (!entry) return json(env, 404, { error: "Fant ikke bidraget" });
  return json(env, 200, {
    status: entry.status,
    partSize: entry.part_size,
    parts: Math.ceil(entry.file_size / entry.part_size),
    file: { name: entry.file_name, size: entry.file_size, type: entry.file_type },
    done: entry.status === "uploading" ? await uploadedParts(env, id) : [],
  });
}

async function apiUploadPart(request, env, id, n) {
  const { entry, response } = await ownUploading(request, env, id);
  if (response) return response;
  if ((request.headers.get("content-type") ?? "") !== "application/octet-stream") return json(env, 415, { error: "type" });
  const r = await uploadPart(env, entry, Number(n), request);
  return json(env, r.status, r.error ? { error: r.error } : { ok: true });
}

async function apiComplete(request, env, id) {
  const { user, entry, response } = await ownUploading(request, env, id);
  if (response) return response;
  const r = await completeUpload(env, user, entry);
  return json(env, r.status, r.error ? { error: r.error } : { ok: true });
}

// ---- Styret ----

async function requireAdmin(request, env) {
  const id = await accessIdentity(env, request, { testMode: testMode(env, request) });
  if (id.error === 503) return { response: view(env, request, "Admin", html`<h1>Admin er ikke satt opp</h1><p>Cloudflare Access mangler for denne adressen.</p>`, { status: 503 }) };
  if (id.error) return { response: json(env, 403, { error: "forbidden" }) };
  return { admin: id };
}

async function adminEntries(request, env) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const p = new URL(request.url).searchParams;
  const msg = p.get("ok") ? { kind: "ok", text: "Lagret." } : p.get("feil") ? { kind: "error", text: p.get("feil").slice(0, 200) } : null;
  return view(env, request, "Bidrag", renderAdminEntries(admin, await listAllEntries(env), msg), { noindex: true });
}

async function adminDecide(request, env, id) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const form = await readForm(request, 4096);
  if (form.error) return json(env, form.error, { error: "body" });
  const r = await decideEntry(env, request, admin, id, form.value.get("decision"), form.value.get("reason"));
  return redirect(env, r.error ? `/admin/bidrag?feil=${encodeURIComponent(r.error)}` : "/admin/bidrag?ok=1");
}

async function adminFile(request, env, id) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const entry = await getEntryForAdmin(env, id);
  if (!entry || entry.status === "uploading" || entry.status === "withdrawn") return json(env, 404, { error: "not_found" });
  const object = await env.MEDIA.get(entry.file_key);
  if (!object) return json(env, 404, { error: "not_found" });
  const name = entry.file_name.replace(/[^\w.\- ]/g, "_");
  return new Response(object.body, {
    headers: headers(env, {
      "Content-Type": entry.file_type,
      "Content-Length": String(object.size),
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    }),
  });
}
