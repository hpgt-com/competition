// Workeren for konkurranse.hpgt.com. Statiske filer serveres av Workers static assets uten å kjøre denne koden.
// Workeren kjører bare for stiene i run_worker_first i wrangler.jsonc, og hver rute står i ROUTES under med metodene
// den tar imot. Feil metode gir 405 med Allow, og ukjent sti under /api/ gir 404.
//
// Alle forespørsler som endrer noe, krever Origin fra egen side (sameOrigin) og en kropp med tak.
import { sponsorList, logoType, LOGO_MAX_BYTES } from "../sponsors.js";
import { CSP_REPORT_PATH } from "../headers.js";
import { readLimited } from "./body.js";
import { RateLimiter } from "./rate-limit.js";
import { page, html } from "../pages/html.js";
import { renderRules, rulesTitle } from "../pages/rules.js";
import { renderHome } from "../pages/home.js";
import { renderPrivacy, privacyTitle } from "../pages/privacy.js";
import { renderLogin, renderLinkSent, renderConfirmLogin, renderLoginFailed, renderOAuthFailed, renderMine, renderLogout } from "../pages/participant.js";
import { arrPhase } from "../pages/arr.js";
import { renderAdminHome, renderAdminMore, renderAdminTilgang, renderAdminContacts, renderAdminEntries, renderAdminMembers, renderAdminJury, renderAdminSettings, renderAdminLog, settingsFromForm, renderAdminPrizes, prizesFromForm, renderAdminPublish, renderPublishPreview, renderAdminYear } from "../pages/admin.js";
import { buildPage, pagePath, mediaDir } from "../publish.js";
import { renderPreview } from "../preview.js";
import { publicationData, parseInclude } from "./publication.js";
import { configured as githubConfigured, currentPage, createPullRequest, reportConfigured, createIssue } from "./github.js";
import { renderReport, renderReportSent, reportTitle, FEEDBACK_TYPES } from "../pages/report.js";
import { backup, restore, wipedAt, deletionDue, wipePersonalData, scheduledDeletion, deletionLate, nightlyCleanup, judgingStarted, resetForNextYear } from "./lifecycle.js";
import { addDays, formatDate } from "../settings.js";
import { renderJury, renderJuryNoGroup } from "../pages/jury.js";
import { renderWebVote } from "../pages/webvote.js";
import { renderVote, renderScreen, renderControl, renderRemote } from "../pages/show.js";
import { qrSvg } from "../qr.js";
import { sha256, randomToken } from "./auth.js";
export { VoteRoom } from "./room.js";
import { loadSettings, saveSettings, saveTestPhase, testPhaseAllowed } from "./settings-store.js";
import {
  groupsForEmail, approvedEntries, groupScores, missingForGroup, locked as juryLocked, saveScore, deliver, listGroups,
  parseGroupForm, createGroup, updateGroup, periodClosed, groupProgress, groupActivity, reminderText, AUDIT_INVITE, AUDIT_REMIND,
} from "./jury.js";
import { myVotes, castVote, webTotals } from "./webvote.js";
import { adminRole, listAdmins, adminCandidates, addAdmin, removeAdmin, setAdminAreas, areaFor, allowed, AREA_HOME, ALL_AREAS, PRESETS, parseAreas } from "./admins.js";
import { parseContactForm, listContacts, createContact, updateContact, deleteContact, setStep } from "./contacts.js";
import { osloToUtc } from "../time.js";
import { memberInfo, lookupMembers, cleanMembers, replaceMembers, deleteMembers, autoApprovable, joinedBy } from "./members.js";
import { audit } from "./audit.js";
import { CATEGORY_IDS, CATEGORIES } from "../settings.js";
import { json, htmlPage, redirect, sameOrigin, readJson, readForm, sessionCookie, testMode, headers, getCookie, clientIp, clock, appNow } from "./http.js";
import {
  normalizeEmail, cleanName, verifyTurnstile, sendEmail, requestLoginLink, consumeLoginToken, createSession, currentUser, endSession,
  SESSION_TTL_S, TOKEN_RE, userForEmail,
} from "./auth.js";
import { accessIdentity } from "./access.js";
import { PROVIDERS, providerEnabled, googleEnabled, microsoftEnabled, startOAuth, finishOAuth, stateCookie } from "./oauth.js";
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
  ["/", { GET: homePage, HEAD: homePage }],
  ["/regler", { GET: rulesPage, HEAD: rulesPage }],
  ["/personvern", { GET: privacyPage, HEAD: privacyPage }],
  ["/meld-fra", { GET: reportPage, POST: reportSubmit }],
  ["/delta", { GET: loginPage }],
  ["/logg-inn/epost", { POST: loginRequest }],
  ["/logg-inn/google", { GET: (r, e) => oauthStart("google", r, e) }],
  ["/logg-inn/google/svar", { GET: (r, e) => oauthCallback("google", r, e) }],
  ["/logg-inn/microsoft", { GET: (r, e) => oauthStart("microsoft", r, e) }],
  ["/logg-inn/microsoft/svar", { GET: (r, e) => oauthCallback("microsoft", r, e) }],
  ["/logg-inn", { GET: loginConfirm, POST: loginVerify }],
  ["/logg-ut", { GET: logoutPage, POST: logout }],
  ["/mine", { GET: minePage }],
  [/^\/mine\/([0-9a-f-]{36})\/trekk$/, { POST: withdrawForm }],
  ["/send-inn", { GET: submitPage }],
  ["/api/entries", { POST: apiCreateEntry }],
  [/^\/api\/entries\/([0-9a-f-]{36})\/parts$/, { GET: apiListParts }],
  [/^\/api\/entries\/([0-9a-f-]{36})\/parts\/(\d{1,5})$/, { PUT: apiUploadPart }],
  [/^\/api\/entries\/([0-9a-f-]{36})\/complete$/, { POST: apiComplete }],
  ["/admin", { GET: adminHome }],
  ["/admin/tilgang", { GET: adminAccess, POST: adminAccessAdd }],
  ["/admin/tilgang/fjern", { POST: adminAccessRemove }],
  ["/admin/tilgang/deler", { POST: adminAccessAreas }],
  ["/admin/kontakter", { GET: adminContacts, POST: adminContactCreate }],
  [/^\/admin\/kontakter\/([0-9a-f-]{36})$/, { POST: adminContactUpdate }],
  [/^\/admin\/kontakter\/([0-9a-f-]{36})\/slett$/, { POST: adminContactDelete }],
  [/^\/admin\/kontakter\/([0-9a-f-]{36})\/hake$/, { POST: adminContactStep }],
  ["/admin/bidrag", { GET: adminEntries }],
  ["/admin/medlemmer", { GET: adminMembers }],
  ["/admin/medlemmer/slett", { POST: adminMembersDelete }],
  ["/admin/medlemmer/krav", { POST: adminMembersRule }],
  ["/api/admin/members", { POST: apiMembersUpload }],
  [/^\/admin\/bidrag\/([0-9a-f-]{36})$/, { POST: adminDecide }],
  [/^\/admin\/bidrag\/([0-9a-f-]{36})\/fil$/, { GET: adminFile }],
  ["/admin/jury", { GET: adminJury, POST: adminJuryCreate }],
  [/^\/admin\/jury\/([0-9a-f-]{36})$/, { POST: adminJuryUpdate }],
  [/^\/admin\/jury\/([0-9a-f-]{36})\/inviter$/, { POST: adminJuryInvite }],
  [/^\/admin\/jury\/([0-9a-f-]{36})\/paaminn$/, { POST: adminJuryRemind }],
  ["/admin/innstillinger", { GET: adminSettings, POST: adminSettingsSave }],
  ["/admin/premier", { GET: adminPrizes, POST: adminPrizesSave }],
  ["/admin/premier/sponsor", { POST: adminSponsorSave }],
  ["/admin/premier/sponsor/ny", { POST: adminSponsorAdd }],
  ["/admin/premier/sponsor/fjern", { POST: adminSponsorRemove }],
  ["/admin/jury/logo", { POST: adminJuryLogo }],
  ["/admin/testfase", { POST: adminTestPhase }],
  ["/admin/logg", { GET: adminLog }],
  ["/admin/mer", { GET: adminMore }],
  ["/jury", { GET: juryPage }],
  [/^\/jury\/bidrag\/([0-9a-f-]{36})$/, { POST: juryScore }],
  [/^\/jury\/bidrag\/([0-9a-f-]{36})\/fil$/, { GET: juryFile }],
  ["/jury/lever", { POST: juryDeliver }],
  ["/stem-nett", { GET: webVotePage, POST: webVoteCast }],
  [/^\/stem-nett\/bilde\/([0-9a-f-]{36})$/, { GET: webVoteImage }],
  ["/stem", { GET: hallPage, POST: hallVote }],
  ["/ws/stem", { GET: hallSocket }],
  ["/ws/skjerm", { GET: screenSocket }],
  ["/skjerm", { GET: screenPage }],
  ["/skjerm/qr.svg", { GET: screenQr }],
  [/^\/skjerm\/fil\/([0-9a-f-]{36})$/, { GET: screenFile }],
  [/^\/skjerm\/sponsor\/([0-9a-f-]{36})$/, { GET: sponsorLogo }],
  ["/kontroll", { GET: controlPage }],
  ["/fjernkontroll", { GET: remotePage }],
  ["/api/show", { POST: showCommand }],
  ["/api/show/reset", { POST: showResetTest }],
  ["/api/show/ready", { POST: showReady }],
  ["/api/show/settings", { POST: showSettings }],
  ["/admin/publiser", { GET: adminPublishPage }],
  ["/admin/publiser/visning", { GET: adminPublishView }],
  ["/api/admin/publish", { GET: apiPublishPreview, POST: apiPublishPr }],
  ["/admin/aar", { GET: adminYear }],
  ["/admin/sikkerhetskopi", { GET: adminBackup }],
  ["/admin/gjenopprett", { POST: adminRestore }],
  ["/admin/slett", { POST: adminWipe }],
  ["/admin/nullstill", { POST: adminReset }],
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

  // Hver natt: sletter personopplysningene når fristen i innstillingene er passert, og rydder bort utløpte innlogginger
  // og avbrutte opplastinger (src/worker/lifecycle.js)
  async scheduled(controller, env, ctx) {
    // Hver for seg, så en feil i ryddingen ikke stopper slettingen
    const run = (event, job) => job.then(
      (r) => console.log(JSON.stringify({ event, ...r })),
      (err) => console.error(JSON.stringify({ event: `${event}-failed`, type: err?.name ?? "Error" })),
    );
    ctx.waitUntil(run("scheduled-deletion", scheduledDeletion(env)));
    ctx.waitUntil(run("nightly-cleanup", nightlyCleanup(env)));
  },
};

// loggedIn: bare om informasjonskapselen for innloggingen finnes (knappen «Logg ut» i toppen). Sider som ellers kan
// mellomlagres offentlig, blir private når den finnes, så knappen ikke deles mellom brukere.
const view = (env, request, title, body, opts = {}) => {
  const loggedIn = !!getCookie(request, "sid");
  const cache = loggedIn && opts.cache?.startsWith("public") ? "private, no-store" : opts.cache;
  return htmlPage(env, request, page({ title, body, path: opts.path ?? new URL(request.url).pathname, noindex: opts.noindex, arr: opts.arr, plain: opts.plain, description: opts.description, tour: env.ENVIRONMENT === "staging", loggedIn }), { ...opts, cache });
};

// Arrangørsidene (Admin og Kåring): antallene i menyen og fasen i overskriften
async function arrInfo(env, request) {
  const [{ settings }, phases, counts] = await Promise.all([
    loadSettings(env),
    room(env).phases(),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM entries WHERE status = 'pending') AS pending,
              (SELECT COUNT(*) FROM jury_groups) AS groups,
              (SELECT COUNT(*) FROM jury_groups WHERE delivered_at IS NOT NULL) AS delivered`,
    ).first(),
  ]);
  const now = appNow(env, request, settings);
  const admin = ADMIN_OF.get(request);
  return { settings, phases, now, phase: arrPhase(settings, phases, now), admin, nav: { pending: counts.pending, groups: counts.groups, delivered: counts.delivered, areas: admin?.areas ?? ALL_AREAS } };
}
const arrView = (env, request, title, body, info, opts = {}) => view(env, request, title, body, { noindex: true, ...opts, arr: info.nav });

// ---- Drift ----

async function health(request, env) {
  let db = false;
  let late = false;
  try {
    db = (await env.DB.prepare("SELECT 1 AS ok").first("ok")) === 1;
  } catch {
    db = false;
  }
  try {
    late = db && (await deletionLate(env));
  } catch {
    // Innstillingene kan ikke leses: databasen svarer, så appen meldes ikke som nede
  }
  const status = db ? 200 : 503;
  if (request.method === "HEAD") return new Response(null, { status, headers: headers(env, { "Cache-Control": "no-store" }) });
  // deletion: «late» når den nattlige slettingen skulle vært gjort for over to døgn siden, så overvåkingen sier fra
  return json(env, status, { ok: db, deletion: !db ? "unknown" : late ? "late" : "ok" });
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

// Forsiden: fasen, kategoriene, premiene og sponsorene fra innstillingene (beslutning 0009). Mellomlagres kort, så
// den tåler mange besøk. Med informasjonskapsel for innlogging lages den uten mellomlagring, med «Mine bidrag».
async function homePage(request, env) {
  const { settings } = await loadSettings(env);
  const loggedIn = !!getCookie(request, "sid") && !!(await currentUser(env, request));
  const results = await homeResults(env);
  return view(env, request, `Foto- og videokonkurransen ${settings.year}`, renderHome(settings, appNow(env, request, settings), { loggedIn, results }), {
    cache: loggedIn ? "private, no-store" : "public, max-age=60",
    description: "Foto- og videokonkurransen til Harstad Hang- og Paragliderklubb: innsending, jury, stemming og kåring.",
  });
}

// Topp tre i hver kategori der kåringen er ferdig, til resultatlisten på forsiden. Ingenting før kategorien er ferdig.
async function homeResults(env) {
  const all = await room(env).allResults().catch(() => ({}));
  const out = {};
  for (const [cat, r] of Object.entries(all)) {
    if (r.phase !== "done" || !r.data) continue;
    const byId = Object.fromEntries(r.data.entries.map((e) => [e.id, e]));
    out[cat] = r.result.rows.slice(0, 3).map((row) => ({ id: row.id, total: row.total, title: byId[row.id]?.title ?? "", by: byId[row.id]?.by ?? "", image: !!byId[row.id]?.image }));
  }
  return out;
}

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

// ---- Meld fra ----

const feedbackLimit = new RateLimiter({ limit: 5, windowMs: 10 * 60_000 });
const REPORT_PAGE_RE = /^\/[A-Za-z0-9/._~%-]{0,199}$/;

const reportView = (env, request, opts, status = 200) =>
  view(env, request, reportTitle, renderReport({
    sitekey: env.TURNSTILE_SITEKEY ?? "",
    testToken: testMode(env, request) ? "test-pass" : null,
    ...opts,
  }), { status, turnstile: true, path: "/meld-fra" });

async function reportPage(request, env) {
  const side = new URL(request.url).searchParams.get("side") ?? "";
  return reportView(env, request, { values: { page: REPORT_PAGE_RE.test(side) ? side : "" } });
}

async function reportSubmit(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const form = await readForm(request, 8192);
  if (form.error) return json(env, form.error, { error: "body" });
  const f = form.value;
  const values = {
    type: FEEDBACK_TYPES.some(([v]) => v === f.get("type")) ? f.get("type") : null,
    page: (f.get("side") ?? "").trim(),
    message: (f.get("melding") ?? "").replace(/\r\n?/g, "\n").trim(),
    contact: (f.get("kontakt") ?? "").trim(),
  };
  const retry = (text, status = 400) => reportView(env, request, { values, msg: { kind: "error", text } }, status);
  // Det skjulte feltet «website» er fylt ut av en robot: svar som om alt gikk bra
  if (f.get("website")) return view(env, request, "Takk", renderReportSent(), { path: "/meld-fra" });
  if (!values.type) return retry("Velg hva det gjelder.");
  if (values.message.length < 5 || values.message.length > 2000) return retry("Skriv hva du vil melde, mellom 5 og 2000 tegn.");
  if (values.page && !REPORT_PAGE_RE.test(values.page)) return retry("Siden skrives som en sti, for eksempel /delta.");
  if (values.contact && (values.contact.length > 254 || !normalizeEmail(values.contact))) return retry("Skriv en gyldig e-postadresse, eller la feltet stå tomt.");
  if (!feedbackLimit.allow(clientIp(request))) return retry("Du har sendt mange meldinger. Vent litt og prøv igjen.", 429);
  if (!(await verifyTurnstile(env, request, f.get("cf-turnstile-response"), "meldfra"))) return retry("Vi kunne ikke bekrefte at du er et menneske. Prøv igjen.", 403);

  const [, , kind] = FEEDBACK_TYPES.find(([v]) => v === values.type);
  const summary = values.message.replace(/\s+/g, " ").slice(0, 60);
  const issue = {
    title: `Konkurranse – ${kind}${values.page ? ` på ${values.page}` : ""}: ${summary}${values.message.length > 60 ? " …" : ""}`,
    body: [
      `**Gjelder:** ${kind}`,
      `**Side:** ${values.page ? `konkurranse.hpgt.com${values.page}` : "ikke oppgitt"}`,
      `**Svar til:** ${values.contact || "ikke oppgitt"}`,
      "",
      "```text",
      values.message.replace(/```/g, "ˋˋˋ"),
      "```",
      "",
      "Meldt via skjemaet på konkurranse.hpgt.com/meld-fra.",
    ].join("\n"),
    labels: ["konkurranse"],
  };
  if (testMode(env, request)) {
    // Ende-til-ende-testene leser saken fra konsollen i wrangler dev, som e-postene
    console.log(`report-issue ${JSON.stringify(issue)}`);
  } else {
    if (!reportConfigured(env)) return retry("Skjemaet kan ikke ta imot meldinger akkurat nå. Prøv igjen senere.", 503);
    try {
      await createIssue(env, issue);
    } catch (e) {
      console.log(JSON.stringify({ event: "report-failed", error: e.message }));
      return retry("Meldingen kunne ikke sendes. Prøv igjen senere.", 502);
    }
  }
  return view(env, request, "Takk", renderReportSent(), { path: "/meld-fra" });
}

async function loginPage(request, env) {
  if (await currentUser(env, request)) return redirect(env, "/mine");
  const { settings } = await loadSettings(env);
  const next = safeNext(new URL(request.url).searchParams.get("neste"));
  return view(env, request, "Logg inn", renderLogin(settings, {
    sitekey: env.TURNSTILE_SITEKEY ?? "",
    testToken: testMode(env, request) ? "test-pass" : null,
    next,
    closed: deadlinePassed(settings, appNow(env, request, settings)),
    google: googleEnabled(env, request),
    microsoft: microsoftEnabled(env, request),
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
      closed: deadlinePassed(settings, appNow(env, request, settings)),
      google: googleEnabled(env, request),
      microsoft: microsoftEnabled(env, request),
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
  if (result.error === "email") return retry("Vi kunne ikke sende e-post akkurat nå. Prøv igjen senere, eller bruk «Meld fra» nederst på siden.", 503);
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

// ---- Innlogging med Google og Microsoft (src/worker/oauth.js) ----

// Hver start skriver en rad i D1. Grensen er romslig, fordi mange kan dele IP-adresse.
const oauthLimit = new RateLimiter({ limit: 30, windowMs: 10 * 60_000 });

async function oauthStart(provider, request, env) {
  if (!providerEnabled(provider, env, request)) return redirect(env, "/delta");
  if (!oauthLimit.allow(clientIp(request))) return view(env, request, "Logg inn", renderOAuthFailed(PROVIDERS[provider].name, "limit"), { status: 429, path: "/delta" });
  const { url, cookie } = await startOAuth(provider, env, request, safeNext(new URL(request.url).searchParams.get("neste")));
  return new Response(null, { status: 303, headers: headers(env, { Location: url, "Cache-Control": "no-store", "Set-Cookie": cookie }) });
}

async function oauthCallback(provider, request, env) {
  if (!providerEnabled(provider, env, request)) return redirect(env, "/delta");
  const result = await finishOAuth(provider, env, request);
  const clear = { "Set-Cookie": stateCookie(provider, "", 0) };
  if (result.error) return view(env, request, "Logg inn", renderOAuthFailed(PROVIDERS[provider].name, result.error), { status: 400, path: "/delta", extra: clear });
  const userId = await userForEmail(env, result.email, result.name, { keepName: true });
  const sid = await createSession(env, userId);
  const res = redirect(env, safeNext(result.next), { "Set-Cookie": sessionCookie(sid, SESSION_TTL_S) });
  res.headers.append("Set-Cookie", stateCookie(provider, "", 0));
  return res;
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

const listNo = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} og ${a[a.length - 1]}`);

// Innsendingen og «Mine bidrag» er samme side, som i prototypen (#dMain)
async function minePage(request, env) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const p = new URL(request.url).searchParams;
  // ?sendt=foto,film: kategoriene som ble sendt inn, for takken i prototypen
  const sent = (p.get("sendt") ?? "").split(",").filter((id) => CATEGORY_IDS.includes(id));
  const names = sent.map((id) => CATEGORIES.find((c) => c.id === id).name.toLowerCase());
  const msg = p.has("sendt")
    ? { kind: "ok", text: `Takk! ${names.length > 1 ? `Bidragene i ${listNo(names)} er lastet opp og venter` : "Bidraget er lastet opp og venter"} på godkjenning. Du får e-post når det er behandlet.` }
    : p.has("trukket") ? { kind: "ok", text: "Bidraget er trukket tilbake." } : null;
  const counts = {};
  for (const id of CATEGORY_IDS) counts[id] = await activeCount(env, user.id, id);
  const resume = p.get("fortsett");
  const own = await listOwnEntries(env, user);
  return view(env, request, "Send inn bidrag", renderMine(settings, user, own, {
    feedback: await ownFeedback(env, request, settings, own),
    closed: deadlinePassed(settings, appNow(env, request, settings)),
    msg,
    counts,
    resume: /^[0-9a-f-]{36}$/.test(resume ?? "") ? resume : null,
  }));
}

// Etter kåringen i en kategori: plassen, poengene og juryens begrunnelser for deltakerens egne bidrag (beslutning
// 0009). Ingenting vises før kategorien er ferdig kåret, så resultatet er hemmelig til da.
async function ownFeedback(env, request, settings, own) {
  const approved = own.filter((e) => e.status === "approved");
  if (!approved.length || appNow(env, request, settings) < osloToUtc(`${settings.eventDate}T00:00`)) return {};
  const all = await room(env).allResults().catch(() => ({}));
  const out = {};
  for (const e of approved) {
    const r = all[e.category];
    if (!r || r.phase !== "done") continue;
    const i = r.result.rows.findIndex((row) => row.id === e.id);
    if (i < 0) continue;
    out[e.id] = { place: i + 1, of: r.result.rows.length, total: r.result.rows[i].total, reasons: [] };
  }
  const ids = Object.keys(out);
  if (ids.length) {
    const { results } = await env.DB.prepare(
      `SELECT s.entry_id, g.name, s.reason FROM jury_scores s JOIN jury_groups g ON g.id = s.group_id
       WHERE s.entry_id IN (${ids.map(() => "?").join(",")}) AND s.inhabil = 0 AND s.reason != '' ORDER BY g.created_at`,
    ).bind(...ids).all();
    for (const row of results) out[row.entry_id].reasons.push({ group: row.name, text: row.reason });
  }
  return out;
}

// Den gamle adressen for skjemaet
function submitPage(request, env) {
  const resume = new URL(request.url).searchParams.get("fortsett");
  return redirect(env, /^[0-9a-f-]{36}$/.test(resume ?? "") ? `/mine?fortsett=${resume}` : "/mine");
}

async function logoutPage(request, env) {
  if (!(await currentUser(env, request))) return redirect(env, "/delta");
  return view(env, request, "Logg ut", renderLogout(), { path: "/delta", noindex: true });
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
  if (deadlinePassed(settings, appNow(env, request, settings))) return json(env, 409, { error: "Fristen for innsending har gått ut" });
  const checked = validateNewEntry(body.value, settings);
  if (checked.error) return json(env, 400, { error: checked.error });
  const full = () => json(env, 409, { error: `Du har allerede sendt inn ${settings.maxPerCat} bidrag i denne kategorien` });
  if ((await activeCount(env, user.id, checked.entry.category)) >= settings.maxPerCat) return full();
  const created = await createEntry(env, user, checked.entry, settings);
  return created ? json(env, 201, created) : full();
}

async function ownUploading(request, env, id) {
  const { user, response } = await apiUser(request, env);
  if (response) return { response };
  const entry = await getOwnEntry(env, user, id);
  if (!entry) return { response: json(env, 404, { error: "Fant ikke bidraget" }) };
  if (entry.status !== "uploading") return { response: json(env, 409, { error: "Bidraget er allerede lastet opp" }) };
  const { settings } = await loadSettings(env);
  if (deadlinePassed(settings, appNow(env, request, settings))) return { response: json(env, 409, { error: "Fristen for innsending har gått ut" }) };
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
  if (!r.error) await autoApprove(env, request, [entry.id]);
  return json(env, r.status, r.error ? { error: r.error } : { ok: true });
}

// ---- Administratorene ----

// Administratoren for forespørselen, til menyen (arrInfo), som bare viser delene personen har tilgang til
const ADMIN_OF = new WeakMap();

// Access bekrefter e-postadressen, og appen avgjør om den er administrator (beslutning 0008), og om personen har
// tilgang til delen av admin adressen hører til (areaFor i admins.js)
async function requireAdmin(request, env) {
  const id = await accessIdentity(env, request, { testMode: testMode(env, request) });
  if (id.error === 503) return { response: view(env, request, "Admin", html`<h1>Admin er ikke satt opp</h1><p>Cloudflare Access mangler for denne adressen.</p>`, { status: 503 }) };
  if (id.error) return { response: json(env, 403, { error: "forbidden" }) };
  const { role, areas, error } = await adminRole(env, id.email);
  if (error === 503) return { response: view(env, request, "Admin", html`<h1>Admin er ikke satt opp</h1><p>Eierne av admin (ADMIN_OWNERS) mangler på Workeren.</p>`, { status: 503 }) };
  if (!role) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/") || path.startsWith("/ws/") || request.method !== "GET") return { response: json(env, 403, { error: "forbidden" }) };
    return { response: view(env, request, "Admin", html`<h1>Ingen tilgang til admin</h1><p>${id.email} er ikke administrator i konkurransen. Be en av eierne om tilgang.</p>`, { status: 403, noindex: true }) };
  }
  const admin = { ...id, role, areas };
  const path = new URL(request.url).pathname;
  if (!allowed(admin, areaFor(path))) {
    if (path.startsWith("/api/") || path.startsWith("/ws/") || request.method !== "GET") return { response: json(env, 403, { error: "forbidden" }) };
    return { response: view(env, request, "Admin", html`<h1>Ingen tilgang til denne delen</h1><p>${id.email} har ikke tilgang til denne delen av admin. Be en av eierne om tilgang under Mer › Brukere og tilgang.</p><p><a href="/admin">Til admin</a></p>`, { status: 403, noindex: true }) };
  }
  ADMIN_OF.set(request, admin);
  return { admin };
}

// Oversikten for arrangøren: fasene, det som venter, nøkkeltall og snarveier
async function adminHome(request, env) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  // Oversikten hører til oppsettet. De andre kommer rett til den første delen de har tilgang til.
  if (!allowed(admin, "oppsett")) return redirect(env, AREA_HOME[admin.areas[0]] ?? "/admin/mer");
  const info = await arrInfo(env, request);
  const { results: byStatus } = await env.DB.prepare("SELECT category, status, COUNT(*) AS n FROM entries GROUP BY category, status").all();
  const count = (status) => Object.fromEntries(byStatus.filter((r) => r.status === status).map((r) => [r.category, r.n]));
  const groups = (await listGroups(env)).map((g) => ({ name: g.name, delivered: !!g.deliveredAt }));
  return arrView(env, request, "Oversikt", renderAdminHome({ settings: info.settings, phases: info.phases, phase: info.phase, now: info.now, pendingBy: count("pending"), approvedBy: count("approved"), groups, members: (await memberInfo(env)).count, webVotes: Object.values(await webTotals(env)).reduce((a, b) => a + (Number(b) || 0), 0) }, info), info);
}

// «Mer»: resten av sidene i Admin (oppsett, tilgang og logg), som i den klikkbare prototypen
async function adminMore(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const info = await arrInfo(env, request);
  return arrView(env, request, "Mer", renderAdminMore(info), info);
}

// Hvem som har tilgang til hva. Tilgangen styres i Cloudflare Access og under Jury, så siden bare forklarer.
async function adminAccess(request, env) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const info = await arrInfo(env, request);
  const { owners, admins } = await listAdmins(env);
  const candidates = admin.role === "owner" ? await adminCandidates(env) : [];
  return arrView(env, request, "Brukere og tilgang", renderAdminTilgang({ groups: await listGroups(env), owners, admins, candidates, me: admin, msg: adminMsg(request) }, info), info);
}

// Kontakter for jury og sponsorer (Admin → Kontakter). Alle administratorer kan endre dem, og alt logges.
async function adminContacts(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const info = await arrInfo(env, request);
  const p = new URL(request.url).searchParams;
  return arrView(env, request, "Kontakter", renderAdminContacts({ contacts: await listContacts(env), msg: adminMsg(request), filter: { type: p.get("type") ?? "", vis: p.get("vis") ?? "", sort: p.get("sort") ?? "" }, edit: p.get("endre") }, info), info);
}

// Tilbake til kontaktlisten med samme filter, og til raden som ble endret
function contactsBack(env, request, r, id = "") {
  const p = new URL(request.url).searchParams;
  const q = new URLSearchParams();
  for (const k of ["type", "vis", "sort"]) if (/^[a-z]{1,12}$/.test(p.get(k) ?? "")) q.set(k, p.get(k));
  if (r.error) q.set("feil", r.error);
  else q.set("ok", "1");
  return redirect(env, `/admin/kontakter?${q}${!r.error && id ? `#k-${id}` : ""}`);
}

async function adminContactCreate(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const parsed = parseContactForm(form);
  if (parsed.error) return redirect(env, `/admin/kontakter?feil=${encodeURIComponent(parsed.error)}`);
  await createContact(env, admin, parsed.value);
  return redirect(env, "/admin/kontakter?ok=1");
}

async function adminContactUpdate(request, env, id) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const parsed = parseContactForm(form);
  if (parsed.error) return contactsBack(env, request, parsed);
  return contactsBack(env, request, await updateContact(env, admin, id, parsed.value), id);
}

async function adminContactStep(request, env, id) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  return contactsBack(env, request, await setStep(env, admin, id, String(form.get("step") ?? ""), form.get("on") === "1"), id);
}

async function adminContactDelete(request, env, id) {
  const { admin, response } = await adminForm(request, env);
  if (response) return response;
  return contactsBack(env, request, await deleteContact(env, admin, id));
}

// Bare eierne legger til og fjerner administratorer. Skjemaet har en valgliste over registrerte brukere og et
// felt for en annen adresse. Feltet brukes hvis det er fylt ut.
async function adminAccessAdd(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  if (admin.role !== "owner") return redirect(env, "/admin/tilgang?feil=Bare%20eierne%20kan%20endre%20administratorene");
  const preset = PRESETS.find(([n]) => n === form.get("preset"));
  const r = await addAdmin(env, admin, String(form.get("email") ?? "").trim() || form.get("user"), preset ? preset[1] : ALL_AREAS);
  return redirect(env, r.error ? `/admin/tilgang?feil=${encodeURIComponent(r.error)}` : "/admin/tilgang?ok=1");
}

// Eierne endrer hvilke deler av admin en administrator har tilgang til: et ferdig oppsett eller avkryssede deler
async function adminAccessAreas(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  if (admin.role !== "owner") return redirect(env, "/admin/tilgang?feil=Bare%20eierne%20kan%20endre%20administratorene");
  const preset = PRESETS.find(([n]) => n === form.get("preset"));
  const r = await setAdminAreas(env, admin, form.get("email"), preset ? preset[1] : parseAreas(form.getAll("areas")));
  return redirect(env, r.error ? `/admin/tilgang?feil=${encodeURIComponent(r.error)}` : "/admin/tilgang?ok=1");
}

async function adminAccessRemove(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  if (admin.role !== "owner") return redirect(env, "/admin/tilgang?feil=Bare%20eierne%20kan%20endre%20administratorene");
  const r = await removeAdmin(env, admin, form.get("email"));
  return redirect(env, r.error ? `/admin/tilgang?feil=${encodeURIComponent(r.error)}` : "/admin/tilgang?ok=1");
}

async function adminEntries(request, env) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const p = new URL(request.url).searchParams;
  const msg = p.get("ok") ? { kind: "ok", text: "Lagret." } : p.get("feil") ? { kind: "error", text: p.get("feil").slice(0, 200) } : null;
  const info = await arrInfo(env, request);
  const entries = await listAllEntries(env);
  const members = await memberInfo(env);
  const rows = members.count ? await lookupMembers(env, entries.map((e) => e.user_email)) : new Map();
  return arrView(env, request, "Bidrag", renderAdminEntries(admin, entries, msg, info, { count: members.count, rows }, p.get("vis") ?? "venter"), info);
}

// Bidrag fra medlemmer i medlemslisten godkjennes automatisk (beslutning 0009). Loggført og med e-post som når en
// administrator godkjenner, med «medlemslisten» som den som godkjente.
async function autoApprove(env, request, ids = null) {
  const { settings } = await loadSettings(env);
  const ok = await autoApprovable(env, settings, ids);
  for (const id of ok) await decideEntry(env, request, { email: "medlemslisten" }, id, "approve");
  return ok.length;
}

async function adminMembers(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const info = await arrInfo(env, request);
  const p = new URL(request.url).searchParams;
  const n = Number(p.get("godkjent"));
  const msg = p.has("lastet") ? { kind: "ok", text: `Medlemslisten er lastet opp med ${Number(p.get("lastet")) || 0} medlemmer.${n ? ` ${n} bidrag som ventet, ble godkjent automatisk.` : ""}` } : adminMsg(request);
  return arrView(env, request, "Medlemsliste", renderAdminMembers({ members: await memberInfo(env), settings: info.settings, joinedBy: joinedBy(info.settings), msg }, info), info);
}

async function apiMembersUpload(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const body = await readJson(request, 1_000_000);
  if (body.error) return json(env, body.error, { error: "body" });
  const r = cleanMembers(body.value?.members);
  if (r.error) return json(env, 400, { error: r.error });
  await replaceMembers(env, admin, r.members);
  const approved = await autoApprove(env, request);
  return json(env, 200, { ok: true, count: r.members.length, approved });
}

async function adminMembersDelete(request, env) {
  const { admin, response } = await adminForm(request, env);
  if (response) return response;
  await deleteMembers(env, admin);
  return redirect(env, "/admin/medlemmer?ok=1");
}

async function adminDecide(request, env, id) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const form = await readForm(request, 4096);
  if (form.error) return json(env, form.error, { error: "body" });
  const r = await decideEntry(env, request, admin, id, form.value.get("decision"), form.value.get("reason"));
  const vis = ["venter", "godkjent", "avvist"].includes(form.value.get("vis")) ? form.value.get("vis") : "venter";
  return redirect(env, r.error ? `/admin/bidrag?vis=${vis}&feil=${encodeURIComponent(r.error)}` : `/admin/bidrag?vis=${vis}&ok=1`);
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

// ---- Administratorene: jury, innstillinger og logg ----

const adminMsg = (request) => {
  const p = new URL(request.url).searchParams;
  return p.get("ok") ? { kind: "ok", text: "Lagret." } : p.get("feil") ? { kind: "error", text: p.get("feil").slice(0, 200) } : null;
};

async function adminJury(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const groups = await listGroups(env);
  const missing = {};
  const progress = {};
  const activity = {};
  for (const g of groups) {
    progress[g.id] = await groupProgress(env, g);
    missing[g.id] = progress[g.id].reduce((n, c) => n + c.entries.filter((e) => e.status === "missing").length, 0);
    activity[g.id] = await groupActivity(env, g);
  }
  const info = await arrInfo(env, request);
  const closed = periodClosed(info.settings, info.now);
  return arrView(env, request, "Jury", renderAdminJury({ groups, missing, progress, activity, closed, totals: await webTotals(env), msg: adminMsg(request), info }), info);
}

async function adminForm(request, env) {
  if (!sameOrigin(request)) return { response: json(env, 403, { error: "origin" }) };
  const { admin, response } = await requireAdmin(request, env);
  if (response) return { response };
  const form = await readForm(request, 16_384);
  if (form.error) return { response: json(env, form.error, { error: "body" }) };
  return { admin, form: form.value };
}

async function adminJuryCreate(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const parsed = parseGroupForm(form, normalizeEmail);
  if (parsed.error) return redirect(env, `/admin/jury?feil=${encodeURIComponent(parsed.error)}`);
  await createGroup(env, admin, parsed.group);
  return redirect(env, "/admin/jury?ok=1");
}

async function adminJuryUpdate(request, env, id) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const parsed = parseGroupForm(form, normalizeEmail);
  if (parsed.error) return redirect(env, `/admin/jury?feil=${encodeURIComponent(parsed.error)}`);
  const r = await updateGroup(env, admin, id, parsed.group);
  return redirect(env, r.error ? `/admin/jury?feil=${encodeURIComponent(r.error)}` : "/admin/jury?ok=1");
}

async function adminJuryInvite(request, env, id) {
  const { admin, response } = await adminForm(request, env);
  if (response) return response;
  const group = (await listGroups(env)).find((g) => g.id === id);
  if (!group) return redirect(env, "/admin/jury?feil=Fant%20ikke%20gruppen");
  const { settings } = await loadSettings(env);
  const origin = new URL(request.url).origin;
  await sendEmail(env, request, {
    to: group.email,
    subject: `Jury i foto- og videokonkurransen ${settings.year}`,
    text: [
      `Hei, ${group.name}!`,
      "",
      `Takk for at dere er jury i foto- og videokonkurransen til Harstad Hang- og Paragliderklubb ${settings.year}.`,
      `Bidragene kan vurderes fram til ${settings.webTo.replace("T", " kl. ")}. Logg inn med denne e-postadressen her:`,
      "",
      `${origin}/jury`,
      "",
      "Dere får en innloggingslenke på e-post hver gang. Reglene står på " + `${origin}/regler`,
    ].join("\n"),
  });
  await audit(env, admin.email, AUDIT_INVITE, id, group.name);
  return redirect(env, "/admin/jury?ok=1");
}

// Påminnelse til en gruppe som ikke har levert, med antallet som gjenstår og fristen. Logges som invitasjonen.
async function adminJuryRemind(request, env, id) {
  const { admin, response } = await adminForm(request, env);
  if (response) return response;
  const group = (await listGroups(env)).find((g) => g.id === id);
  if (!group) return redirect(env, "/admin/jury?feil=Fant%20ikke%20gruppen");
  const { settings } = await loadSettings(env);
  if (group.deliveredAt) return redirect(env, "/admin/jury?feil=Gruppen%20har%20allerede%20levert");
  if (periodClosed(settings, appNow(env, request, settings))) return redirect(env, "/admin/jury?feil=Perioden%20har%20stengt");
  const missing = await missingForGroup(env, group);
  try {
    await sendEmail(env, request, {
      to: group.email,
      subject: `Påminnelse: juryvurderingen i foto- og videokonkurransen ${settings.year}`,
      text: reminderText({ group, settings, missing, origin: new URL(request.url).origin }),
    });
  } catch {
    return redirect(env, "/admin/jury?feil=E-posten%20kunne%20ikke%20sendes");
  }
  await audit(env, admin.email, AUDIT_REMIND, id, `${group.name}: ${missing} gjenstår`);
  return redirect(env, "/admin/jury?ok=1");
}

async function adminSettings(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const { settings, testPhase } = await loadSettings(env);
  const info = await arrInfo(env, request);
  return arrView(env, request, "Innstillinger", renderAdminSettings({ settings, msg: adminMsg(request), info, testPhase: testPhaseAllowed(env) ? testPhase : null }), info);
}

// Testfasen i testmiljøet (src/time.js): appen later som datoen er midt i fasen. Finnes ikke i drift.
async function adminTestPhase(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const r = await saveTestPhase(env, admin, String(form.get("phase") ?? ""));
  if (r.error) return json(env, testPhaseAllowed(env) ? 400 : 404, { error: r.error });
  return redirect(env, "/admin/innstillinger?ok=1");
}

async function adminSettingsSave(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const next = settingsFromForm(form, settings);
  const r = await saveSettings(env, admin, next);
  if (r.errors) {
    const info = await arrInfo(env, request);
    return arrView(env, request, "Innstillinger", renderAdminSettings({ settings: next, errors: r.errors, info, testPhase: testPhaseAllowed(env) ? settings.testPhase : null }), info, { status: 400 });
  }
  return redirect(env, "/admin/innstillinger?ok=1");
}

// Premiene for hver plass i hver kategori, og sponsorene (Mer › Premier)
// Kravet til hvor lenge innsenderen må ha vært medlem (Mer › Medlemsliste). Samme innstilling som under Innstillinger.
async function adminMembersRule(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const v = String(form.get("minMemberMonths") ?? "");
  const r = await saveSettings(env, admin, { ...settings, minMemberMonths: v === "" ? NaN : Number(v) });
  if (r.errors) return redirect(env, `/admin/medlemmer?feil=${encodeURIComponent(r.errors.join(". "))}`);
  return redirect(env, "/admin/medlemmer?ok=1");
}

async function adminPrizes(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const info = await arrInfo(env, request);
  return arrView(env, request, "Premier", renderAdminPrizes({ settings, msg: adminMsg(request), info }), info);
}

// Logoene til sponsorene (Admin › Premier) og jurygruppene (Admin › Jury). Skjemaet er multipart fordi logoen lastes opp
// i samme skjema. Logoen lagres i R2 under sponsors/, bare PNG, JPEG eller WebP (sjekket på de første bytene), opptil
// 1 MB. Den gamle logoen slettes. Alt lagres i innstillingene, så det logges som andre endringer.
async function logoForm(request, env) {
  if (!sameOrigin(request)) return { response: json(env, 403, { error: "origin" }) };
  const { admin, response } = await requireAdmin(request, env);
  if (response) return { response };
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  if (type !== "multipart/form-data") return { response: json(env, 415, { error: "type" }) };
  // Uten Content-Length ville hele kroppen blitt lest før størrelsen kan sjekkes
  const length = request.headers.get("content-length");
  if (length === null || !/^\d+$/.test(length)) return { response: json(env, 411, { error: "length" }) };
  if (Number(length) > LOGO_MAX_BYTES + 20_000) return { error: "Logoen kan være opptil 1 MB" };
  try { return { admin, form: await request.formData() }; } catch { return { response: json(env, 400, { error: "body" }) }; }
}

// Ny logo fra skjemaet, eller fjernet logo. Gir { logo, oldKey } eller { error }.
async function logoUpload(env, form, old) {
  const file = form.get("logo");
  if (file && typeof file === "object" && file.size > 0) {
    if (file.size > LOGO_MAX_BYTES) return { error: "Logoen kan være opptil 1 MB" };
    const bytes = await file.arrayBuffer();
    const ct = logoType(bytes);
    if (!ct) return { error: "Logoen må være PNG, JPEG eller WebP" };
    const id = crypto.randomUUID();
    await env.MEDIA.put(`sponsors/${id}`, bytes, { httpMetadata: { contentType: ct } });
    return { logo: id, oldKey: old ? `sponsors/${old}` : null };
  }
  if (form.get("removeLogo") === "1" && old) return { logo: "", oldKey: `sponsors/${old}` };
  return { logo: old ?? "", oldKey: null };
}

async function saveLogoSettings(env, admin, next, up, old, back) {
  const r = await saveSettings(env, admin, next);
  if (r.errors) {
    if (up.logo && up.logo !== old) await env.MEDIA.delete(`sponsors/${up.logo}`);
    return redirect(env, `${back.split("#")[0]}?feil=${encodeURIComponent(r.errors[0])}#${back.split("#")[1]}`);
  }
  if (up.oldKey) await env.MEDIA.delete(up.oldKey);
  return redirect(env, `${back.split("#")[0]}?ok=1#${back.split("#")[1]}`);
}

async function adminSponsorSave(request, env) {
  const back = "/admin/premier#sponsorer";
  const f = await logoForm(request, env);
  if (f.response) return f.response;
  if (f.error) return redirect(env, `/admin/premier?feil=${encodeURIComponent(f.error)}#sponsorer`);
  const { settings } = await loadSettings(env);
  const name = String(f.form.get("name") ?? "");
  if (!sponsorList(settings).some((s) => s.name === name)) return redirect(env, `/admin/premier?feil=${encodeURIComponent("Ukjent sponsor")}#sponsorer`);
  const old = settings.sponsorInfo[name] ?? {};
  const up = await logoUpload(env, f.form, old.logo);
  if (up.error) return redirect(env, `/admin/premier?feil=${encodeURIComponent(up.error)}#sponsorer`);
  const info = { url: String(f.form.get("url") ?? "").trim().slice(0, 200), white: f.form.get("white") === "1", logo: up.logo };
  if (!info.url) delete info.url;
  if (!info.logo) delete info.logo;
  return saveLogoSettings(env, f.admin, { ...settings, sponsorInfo: { ...settings.sponsorInfo, [name]: info } }, up, old.logo, back);
}

// Logo og hvit bakgrunn for én jurygruppe
async function adminJuryLogo(request, env) {
  const back = "/admin/jury#jurylogo";
  const f = await logoForm(request, env);
  if (f.response) return f.response;
  if (f.error) return redirect(env, `/admin/jury?feil=${encodeURIComponent(f.error)}#jurylogo`);
  const { settings } = await loadSettings(env);
  const id = String(f.form.get("group") ?? "");
  if (!(await listGroups(env)).some((g) => g.id === id)) return redirect(env, `/admin/jury?feil=${encodeURIComponent("Ukjent jurygruppe")}#jurylogo`);
  const old = settings.juryInfo[id] ?? {};
  const up = await logoUpload(env, f.form, old.logo);
  if (up.error) return redirect(env, `/admin/jury?feil=${encodeURIComponent(up.error)}#jurylogo`);
  const info = { white: f.form.get("white") === "1", logo: up.logo };
  if (!info.logo) delete info.logo;
  return saveLogoSettings(env, f.admin, { ...settings, juryInfo: { ...settings.juryInfo, [id]: info } }, up, old.logo, back);
}

// Sponsorer uten premie: legges til og fjernes med navn
async function adminSponsorAdd(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) return redirect(env, `/admin/premier?feil=${encodeURIComponent("Skriv navnet på sponsoren")}#sponsorer`);
  if (sponsorList(settings).some((s) => s.name === name)) return redirect(env, `/admin/premier?feil=${encodeURIComponent("Sponsoren står allerede i listen")}#sponsorer`);
  const r = await saveSettings(env, admin, { ...settings, extraSponsors: [...settings.extraSponsors, name] });
  return redirect(env, r.errors ? `/admin/premier?feil=${encodeURIComponent(r.errors[0])}#sponsorer` : "/admin/premier?ok=1#sponsorer");
}

async function adminSponsorRemove(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const name = String(form.get("name") ?? "");
  if (!settings.extraSponsors.includes(name)) return redirect(env, `/admin/premier?feil=${encodeURIComponent("Bare sponsorer uten premie kan fjernes her. Fjern sponsoren fra premien i stedet.")}#sponsorer`);
  const info = { ...settings.sponsorInfo };
  const logo = info[name]?.logo;
  delete info[name];
  const r = await saveSettings(env, admin, { ...settings, extraSponsors: settings.extraSponsors.filter((n) => n !== name), sponsorInfo: info });
  if (!r.errors && logo) await env.MEDIA.delete(`sponsors/${logo}`);
  return redirect(env, r.errors ? `/admin/premier?feil=${encodeURIComponent(r.errors[0])}#sponsorer` : "/admin/premier?ok=1#sponsorer");
}

// Logoen til en sponsor, for storskjermen og Admin › Premier
async function sponsorLogo(request, env, id) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const object = await env.MEDIA.get(`sponsors/${id}`);
  if (!object) return json(env, 404, { error: "not_found" });
  return new Response(object.body, {
    headers: headers(env, { "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream", "Content-Length": String(object.size), "Content-Disposition": "inline", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" }),
  });
}

async function adminPrizesSave(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const next = prizesFromForm(form, settings);
  const r = await saveSettings(env, admin, next);
  if (r.errors) {
    const info = await arrInfo(env, request);
    return arrView(env, request, "Premier", renderAdminPrizes({ settings: next, errors: r.errors, info }), info, { status: 400 });
  }
  return redirect(env, "/admin/premier?ok=1");
}

async function adminLog(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const { results } = await env.DB.prepare(
    // Eldre rader om juryvurderinger har poengene i details. De vises aldri: en administrator kan delta selv.
    "SELECT at, actor, action, CASE WHEN action = 'Lagret juryvurdering' THEN NULL ELSE details END AS details FROM audit_log ORDER BY id DESC LIMIT 500",
  ).all();
  const info = await arrInfo(env, request);
  return arrView(env, request, "Logg", renderAdminLog(results, info), info);
}

// ---- Juryen ----

const MEMBER_COOKIE = "jm";
const memberFrom = (request) => {
  const v = getCookie(request, MEMBER_COOKIE);
  try {
    return v ? decodeURIComponent(v).slice(0, 80) : "";
  } catch {
    return "";
  }
};
const memberCookie = (name) => `${MEMBER_COOKIE}=${encodeURIComponent(name)}; Path=/jury; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`;

async function juryContext(request, env) {
  const user = await currentUser(env, request);
  if (!user) return { response: redirect(env, "/delta?neste=%2Fjury") };
  const groups = await groupsForEmail(env, user.email);
  if (!groups.length) return { response: view(env, request, "Jury", renderJuryNoGroup(user.email), { status: 403, path: "/jury" }) };
  const want = new URL(request.url).searchParams.get("g");
  const group = groups.find((g) => g.id === want) ?? groups[0];
  const { settings } = await loadSettings(env);
  return { user, groups, group, settings };
}

async function juryPage(request, env) {
  const { groups, group, settings, response } = await juryContext(request, env);
  if (response) return response;
  const p = new URL(request.url).searchParams;
  const allowed = CATEGORY_IDS.filter((c) => group.share[c] > 0);
  const category = allowed.includes(p.get("k")) ? p.get("k") : allowed[0] ?? "foto";
  const msg = p.get("ok") ? { kind: "ok", text: p.get("ok") === "levert" ? "Vurderingen er levert og låst. Takk!" : "Lagret." }
    : p.get("feil") ? { kind: "error", text: p.get("feil").slice(0, 200) } : null;
  return view(env, request, `Jury: ${group.name}`, renderJury({
    settings, group, groups, category,
    entries: await approvedEntries(env, category),
    scores: await groupScores(env, group.id),
    missing: await missingForGroup(env, group),
    locked: juryLocked(group, settings, appNow(env, request, settings)),
    member: memberFrom(request),
    msg,
  }), { path: "/jury", noindex: true });
}

const cleanMember = (group, value) => {
  const name = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
  if (!name) return null;
  return group.members.length && !group.members.includes(name) ? null : name;
};

async function juryScore(request, env, id) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { group, settings, response } = await juryContext(request, env);
  if (response) return response;
  const form = await readForm(request, 8192);
  if (form.error) return json(env, form.error, { error: "body" });
  const entry = await env.DB.prepare("SELECT id, category FROM entries WHERE id = ? AND status = 'approved'").bind(id).first();
  const back = (q) => redirect(env, `/jury?g=${group.id}&k=${entry?.category ?? "foto"}&${q}#b-${id}`);
  const asJson = request.headers.get("accept") === "application/json";
  if (!entry) return asJson ? json(env, 404, { error: "Fant ikke bidraget" }) : back("feil=Fant%20ikke%20bidraget");
  const member = cleanMember(group, form.value.get("member"));
  if (!member) return asJson ? json(env, 400, { error: "Velg navnet ditt" }) : back("feil=Velg%20navnet%20ditt");
  let r;
  try {
    r = await saveScore(env, group, entry, form.value, member, settings, appNow(env, request, settings));
  } catch {
    r = { error: "Poengene er låst" };
  }
  // Lagring fra skriptet (public/assets/js/jury.js) får JSON, skjemaet uten skript sendes tilbake til siden
  const res = request.headers.get("accept") === "application/json"
    ? json(env, r.error ? 409 : 200, r.error ? { error: r.error } : { ok: true, missing: await missingForGroup(env, group) })
    : back(r.error ? `feil=${encodeURIComponent(r.error)}` : "ok=1");
  res.headers.append("Set-Cookie", memberCookie(member));
  return res;
}

async function juryDeliver(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { group, settings, response } = await juryContext(request, env);
  if (response) return response;
  const form = await readForm(request, 2048);
  if (form.error) return json(env, form.error, { error: "body" });
  const member = cleanMember(group, form.value.get("member"));
  if (!member) return redirect(env, `/jury?g=${group.id}&feil=Velg%20navnet%20ditt`);
  const r = await deliver(env, group, member, settings, appNow(env, request, settings));
  return redirect(env, `/jury?g=${group.id}&${r.error ? `feil=${encodeURIComponent(r.error)}` : "ok=levert"}`);
}

async function juryFile(request, env, id) {
  const { group, response } = await juryContext(request, env);
  if (response) return response;
  const entry = await env.DB.prepare("SELECT category, file_key, file_type, file_name FROM entries WHERE id = ? AND status = 'approved'").bind(id).first();
  if (!entry || !(group.share[entry.category] > 0)) return json(env, 404, { error: "not_found" });
  return serveFile(env, request, entry, new URL(request.url).searchParams.get("vis") === "1" && entry.file_type.startsWith("image/"));
}

async function serveFile(env, request, entry, inline) {
  const object = await env.MEDIA.get(entry.file_key);
  if (!object) return json(env, 404, { error: "not_found" });
  const name = entry.file_name.replace(/[^\w.\- ]/g, "_");
  return new Response(object.body, {
    headers: headers(env, {
      "Content-Type": entry.file_type,
      "Content-Length": String(object.size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "Cache-Control": "private, max-age=3600",
    }),
  });
}

// ---- Internettstemmingen ----

function webPhase(settings, now = Date.now()) {
  if (now < osloToUtc(`${settings.webFrom}T00:00`)) return "before";
  return periodClosed(settings, now) ? "after" : "open";
}

// Uten innlogging vises status og innlogging, som i prototypen
async function webVotePage(request, env) {
  const user = await currentUser(env, request);
  const { settings } = await loadSettings(env);
  const p = new URL(request.url).searchParams;
  const category = CATEGORY_IDS.includes(p.get("k")) ? p.get("k") : "foto";
  const phase = webPhase(settings, appNow(env, request, settings));
  const msg = p.get("ok") ? { kind: "ok", text: "Stemmen er registrert." } : p.get("feil") ? { kind: "error", text: p.get("feil").slice(0, 200) } : null;
  return view(env, request, "Stem på nett", renderWebVote({
    settings, user, category, phase, msg,
    google: googleEnabled(env, request),
    microsoft: microsoftEnabled(env, request),
    entries: user && phase === "open" ? await approvedEntries(env, category) : [],
    votes: user ? await myVotes(env, user) : {},
  }), { path: "/stem-nett" });
}

async function webVoteCast(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const user = await currentUser(env, request);
  if (!user) return redirect(env, "/delta?neste=%2Fstem-nett");
  const form = await readForm(request, 1024);
  if (form.error) return json(env, form.error, { error: "body" });
  const { settings } = await loadSettings(env);
  const category = form.value.get("category");
  const r = await castVote(env, user, category, form.value.get("entry"), settings, appNow(env, request, settings));
  const k = CATEGORY_IDS.includes(category) ? category : "foto";
  return redirect(env, `/stem-nett?k=${k}&${r.error ? `feil=${encodeURIComponent(r.error)}` : "ok=1"}`);
}

// Bildene til godkjente bidrag på stemmesidene (salen og nett), fra internettstemmingen åpner. Bidragene vises da for
// alle som logger inn, så bildene er ikke hemmelige lenger.
async function webVoteImage(request, env, id) {
  const { settings } = await loadSettings(env);
  if (webPhase(settings, appNow(env, request, settings)) === "before") return json(env, 404, { error: "not_found" });
  const entry = await env.DB.prepare("SELECT file_key, file_type, file_name FROM entries WHERE id = ? AND status = 'approved' AND file_type LIKE 'image/%'").bind(id).first();
  if (!entry) return json(env, 404, { error: "not_found" });
  return serveFile(env, request, entry, true);
}


// ---- Kåringen ----

const room = (env) => env.ROOM.get(env.ROOM.idFromName("show"));
const HALL_COOKIE = "s";
const HALL_SID = /^[A-Za-z0-9_-]{43}$/;

// IP-adressen brukes bare som SHA-256 i minnet til VoteRoom, aldri lagret. I testmodus kan lasttesten oppgi IP i
// X-Test-Ip, så den kan simulere mange nett (test/load/hall.mjs).
const ipKey = async (request, env) => {
  const test = testMode(env, request) ? request.headers.get("x-test-ip") : null;
  return (await sha256(test ?? request.headers.get("cf-connecting-ip") ?? "")).slice(0, 32);
};
const normCode = (v) => String(v ?? "").replace(/\D/g, "").slice(0, 6);

async function hallPage(request, env) {
  const p = new URL(request.url).searchParams;
  const code = normCode(p.get("k") ?? getCookie(request, "kode"));
  const now = clock(env, request);
  const info = await room(env).hallInfo(code, now);
  const cat = CATEGORY_IDS.includes(p.get("kat")) ? p.get("kat") : info.cat;
  const { settings } = await loadSettings(env);
  const entries = (await approvedEntries(env, cat)).map((e) => ({ id: e.id, title: e.title, by: e.user_name, url: e.url, image: e.file_type.startsWith("image/") }));
  const msg = p.get("stemt") ? { kind: "ok", text: "Stemmen er registrert. Du kan endre den til stemmingen stenger." }
    : p.get("feil") ? { kind: "error", text: p.get("feil").slice(0, 200) }
    : p.get("k") && info.cats[cat].open && !info.cats[cat].codeOk ? { kind: "error", text: "Koden stemmer ikke. Sjekk koden på storskjermen og prøv igjen." } : null;
  const res = view(env, request, "Stem", renderVote({
    year: settings.year,
    cat,
    categories: CATEGORIES,
    state: info.cats[cat],
    entries,
    code,
    sitekey: env.TURNSTILE_SITEKEY ?? "",
    testToken: testMode(env, request) ? "test-pass" : null,
    chosen: p.get("stemt"),
    msg,
    now,
  }), { turnstile: true, path: "/stem" });
  // Koden fra storskjermen huskes, så mobilen er koblet til neste gang
  if (p.get("k") && code.length === 6) res.headers.append("Set-Cookie", `kode=${code}; Path=/stem; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`);
  return res;
}

async function hallVote(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const form = await readForm(request, 4096);
  if (form.error) return json(env, form.error, { error: "body" });
  const f = form.value;
  let sid = getCookie(request, HALL_COOKIE);
  const fresh = !HALL_SID.test(sid ?? "");
  if (fresh) sid = randomToken();
  const r = room(env);
  // Turnstile bare første gang en mobil stemmer. Senere endringer bruker økten.
  const needsCheck = fresh || !(await r.isVerified(sid));
  if (needsCheck && !(await verifyTurnstile(env, request, f.get("cf-turnstile-response"), "vote"))) {
    return redirect(env, "/stem?feil=" + encodeURIComponent("Vi kunne ikke bekrefte at du er et menneske. Prøv igjen."));
  }
  const code = normCode(f.get("code"));
  const result = await r.vote({ sid, ipKey: await ipKey(request, env), code, entry: String(f.get("entry") ?? ""), verified: needsCheck });
  const cookies = [`${HALL_COOKIE}=${sid}; Path=/stem; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`, `kode=${code}; Path=/stem; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`];
  const res = redirect(env, result.error ? `/stem?feil=${encodeURIComponent(result.error)}` : `/stem?stemt=${encodeURIComponent(result.entry)}`);
  for (const c of cookies) res.headers.append("Set-Cookie", c);
  return res;
}

async function hallSocket(request, env) {
  if (request.headers.get("upgrade") !== "websocket") return json(env, 426, { error: "upgrade" });
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const fwd = new Request(request, { headers: new Headers(request.headers) });
  fwd.headers.set("x-role", "voter");
  fwd.headers.set("x-ip-key", await ipKey(request, env));
  return room(env).fetch(fwd);
}

async function screenSocket(request, env) {
  if (request.headers.get("upgrade") !== "websocket") return json(env, 426, { error: "upgrade" });
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const fwd = new Request(request, { headers: new Headers(request.headers) });
  // Bare Kåring (/kontroll) ber om fasiten. Storskjermen og fjernkontrollen får visningen uten den.
  fwd.headers.set("x-role", new URL(request.url).searchParams.get("rolle") === "kontroll" ? "control" : "screen");
  fwd.headers.set("x-ip-key", "");
  return room(env).fetch(fwd);
}

async function screenPage(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  return htmlPage(env, request, page({ title: "Storskjerm", body: renderScreen(), bare: true }), { screen: true });
}

async function screenQr(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const code = normCode(new URL(request.url).searchParams.get("k"));
  const url = `${env.VOTE_URL || `${new URL(request.url).origin}/stem`}?k=${code}`;
  return new Response(qrSvg(url), { headers: headers(env, { "Content-Type": "image/svg+xml", "Cache-Control": "private, max-age=60" }) });
}

async function screenFile(request, env, id) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const entry = await env.DB.prepare("SELECT file_key, file_type, file_name FROM entries WHERE id = ? AND status = 'approved'").bind(id).first();
  if (!entry) return json(env, 404, { error: "not_found" });
  return serveFile(env, request, entry, true);
}

// «Nullstill kåringen» finnes bare i testmiljøet, så generalprøven kan kjøres flere ganger. I drift kan poeng og stemmer
// ikke åpnes igjen etter at de er låst (AGENTS.md).
const showResetAllowed = (env, request) => env.ENVIRONMENT === "staging" || testMode(env, request);

async function showResetTest(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  if (!showResetAllowed(env, request)) return json(env, 403, { error: "Bare i testmiljøet" });
  await env.DB.prepare("DELETE FROM hall_tallies").run();
  await room(env).reset();
  await audit(env, admin.email, "Nullstilte kåringen (testmiljøet)", null, null);
  return json(env, 200, { ok: true });
}

async function controlPage(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const info = await arrInfo(env, request);
  return arrView(env, request, "Kåring", renderControl({ testReset: showResetAllowed(env, request) }), info);
}

async function remotePage(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  return view(env, request, "Fjernkontroll", renderRemote(), { noindex: true, plain: true });
}

const SHOW_ACTIONS = ["prepare", "include", "category", "open", "countdown", "uncount", "newcode", "manual", "next", "undo", "prev", "repeat", "skip", "alljury", "clearvotes", "pause", "join", "all", "thanks"];

async function showCommand(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const body = await readJson(request, 16_384);
  if (body.error) return json(env, body.error, { error: "body" });
  const { action, ...args } = body.value ?? {};
  if (!SHOW_ACTIONS.includes(action)) return json(env, 400, { error: "Ukjent kommando" });
  const r = await room(env).command(action, args, admin.email);
  return json(env, r.error ? 409 : 200, r);
}

// Formel, vekter, avkrysningene og premiene fra Kåring. Lagres i innstillingene som under Admin, og logges.
// Poengene i en kategori der avsløringen har startet, er allerede regnet og låst (startReveal), så de endres ikke.
async function showSettings(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const body = await readJson(request, 8192);
  if (body.error) return json(env, body.error, { error: "body" });
  const v = body.value ?? {};
  const { settings } = await loadSettings(env);
  const next = structuredClone(settings);
  if (v.mode !== undefined) next.mode = v.mode;
  if (v.wJ !== undefined) next.wJ = Number(v.wJ);
  if (v.wN !== undefined) next.wN = Number(v.wN);
  if (v.whyFirst !== undefined) next.whyFirst = !!v.whyFirst;
  if (v.webAll !== undefined) next.webAll = !!v.webAll;
  if (v.topN !== undefined) next.topN = Number(v.topN);
  if (v.prizes && CATEGORY_IDS.includes(v.prizes.cat) && Array.isArray(v.prizes.list)) {
    next.prizes[v.prizes.cat] = [0, 1, 2].map((i) => String(v.prizes.list[i] ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200));
  }
  const r = await saveSettings(env, admin, next);
  if (r.errors) return json(env, 400, { error: r.errors.join(". ") });
  await room(env).command("refresh", {}, admin.email);
  return json(env, 200, { ok: true });
}

async function showReady(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const body = await readJson(request, 1024);
  if (body.error) return json(env, body.error, { error: "body" });
  return json(env, 200, await room(env).setReady(body.value ?? {}));
}

// ---- Publisering og året ----

async function adminPublishPage(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const { notDone } = await publicationData(env, room(env), settings, parseInclude(""));
  const info = await arrInfo(env, request);
  return arrView(env, request, "Publiser", renderAdminPublish({ settings, githubReady: githubConfigured(env), notDone, info }), info);
}

// Siden slik den blir på hpgt.com. Bildene vises fra originalene her, i stedet for adressene på hpgt.com.
async function adminPublishView(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const url = new URL(request.url);
  const include = parseInclude(url.searchParams.getAll("include").join(","));
  const { data } = await publicationData(env, room(env), settings, include);
  const markdown = buildPage(await existingPage(env, settings.year), data);
  const images = Object.fromEntries(data.photos.map((p) => [`/media/competitions/${settings.year}/entries/${p.file}`, `/admin/bidrag/${p.id}/fil`]));
  return htmlPage(env, request, renderPublishPreview({ article: renderPreview(markdown, images) }));
}

async function existingPage(env, year) {
  if (!githubConfigured(env)) return null;
  try {
    return await currentPage(env, pagePath(year));
  } catch {
    return null;
  }
}

async function apiPublishPreview(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const include = parseInclude(new URL(request.url).searchParams.get("include"));
  const { data, notDone } = await publicationData(env, room(env), settings, include);
  const markdown = buildPage(await existingPage(env, settings.year), data);
  return json(env, 200, {
    markdown,
    page: pagePath(settings.year),
    images: include.images ? data.photos.map((p) => ({ id: p.id, path: `${mediaDir(settings.year)}/${p.file}` })) : [],
    notDone,
  });
}

async function apiPublishPr(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  if (!githubConfigured(env)) return json(env, 409, { error: "GitHub-appen er ikke satt opp" });
  const body = await readJson(request, 95 * 1024 * 1024);
  if (body.error) return json(env, body.error, { error: "Ugyldig forespørsel" });
  const { settings } = await loadSettings(env);
  const include = parseInclude((body.value.include ?? []).join(","));
  const { data } = await publicationData(env, room(env), settings, include);
  const markdown = buildPage(await existingPage(env, settings.year), data);
  // Bare bildene appen selv har beregnet stier for, og bare JPEG
  const allowed = new Set(include.images ? data.photos.map((p) => `${mediaDir(settings.year)}/${p.file}`) : []);
  const images = (body.value.images ?? []).filter((i) => allowed.has(i.path) && typeof i.base64 === "string" && i.base64.startsWith("/9j/"));
  const toBase64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  try {
    const url = await createPullRequest(env, {
      branch: `konkurranse-${settings.year}-${stamp}`,
      title: `Resultatene fra foto- og videokonkurransen ${settings.year}`,
      body: `Laget av konkurranseappen på konkurranse.hpgt.com. Siden og ${images.length} bilder. Avsnitt skrevet i Pages CMS er ikke endret.`,
      files: [{ path: pagePath(settings.year), base64: toBase64(markdown) }, ...images.map((i) => ({ path: i.path, base64: i.base64 }))],
    });
    await audit(env, admin.email, "Lagde pull request til hpgt-web", null, url);
    return json(env, 200, { url });
  } catch (e) {
    return json(env, 502, { error: e.message });
  }
}

async function adminYear(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  const info = await arrInfo(env, request);
  return arrView(env, request, "Sikkerhetskopi og nytt år", renderAdminYear({
    settings,
    wiped: (await wipedAt(env)) ? JSON.parse(await wipedAt(env)) : null,
    due: deletionDue(settings),
    deletionDate: formatDate(addDays(settings.eventDate, settings.deleteAfterDays)),
    msg: adminMsg(request),
    info,
  }), info);
}

async function adminBackup(request, env) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  const { settings } = await loadSettings(env);
  // Kopien har poengene og stemmene. En administrator kan delta selv, så til vurderingen er stengt, er den bare for eierne.
  if (admin.role !== "owner" && !periodClosed(settings, appNow(env, request, settings)) && (await judgingStarted(env))) {
    return redirect(env, `/admin/aar?feil=${encodeURIComponent("Bare eierne kan laste ned sikkerhetskopien før juryen og internettstemmingen er stengt, fordi den inneholder poeng og stemmer")}`);
  }
  const data = await backup(env);
  await audit(env, admin.email, "Lastet ned sikkerhetskopi", null, null);
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(new Date());
  return new Response(JSON.stringify(data), {
    headers: headers(env, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="konkurranse-${settings.year}-${date}.json"`,
      "Cache-Control": "no-store",
    }),
  });
}

async function adminRestore(request, env) {
  if (!sameOrigin(request)) return json(env, 403, { error: "origin" });
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;
  if (Number(request.headers.get("content-length")) > 50 * 1024 * 1024) return redirect(env, "/admin/aar?feil=Filen%20er%20for%20stor");
  let data;
  try {
    const file = (await request.formData()).get("file");
    data = JSON.parse(await file.text());
  } catch {
    return redirect(env, "/admin/aar?feil=Kunne%20ikke%20lese%20filen");
  }
  const r = await restore(env, admin, data);
  return redirect(env, r.error ? `/admin/aar?feil=${encodeURIComponent(r.error)}` : "/admin/aar?ok=1");
}

async function adminWipe(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  if (form.get("confirm") !== "SLETT") return redirect(env, "/admin/aar?feil=Skriv%20SLETT%20for%20%C3%A5%20bekrefte");
  await wipePersonalData(env, admin.email);
  return redirect(env, "/admin/aar?ok=1");
}

async function adminReset(request, env) {
  const { admin, form, response } = await adminForm(request, env);
  if (response) return response;
  if (form.get("confirm") !== "NULLSTILL") return redirect(env, "/admin/aar?feil=Skriv%20NULLSTILL%20for%20%C3%A5%20bekrefte");
  const { settings } = await loadSettings(env);
  const r = await resetForNextYear(env, admin, settings, room(env));
  return redirect(env, r.error ? `/admin/aar?feil=${encodeURIComponent(r.error)}` : "/admin/aar?ok=1");
}
