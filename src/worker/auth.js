// Innlogging for deltakere og stemmegivere på nett: lenke på e-post (beslutning 0002), uten passord.
//  - Lenken er engangs og gyldig i 30 minutter. Bare SHA-256 av tokenet lagres.
//  - Maks 3 lenker per e-postadresse i timen (lagret i D1, ingen IP) og 10 per IP i timen (bare i minnet).
//  - Lenken åpner en side med en knapp. Først når knappen trykkes, brukes tokenet. Da kan ikke en skanner i
//    e-postprogrammet logge inn ved å åpne lenken.
//  - Økten er en tilfeldig verdi i en HttpOnly-informasjonskapsel. Bare SHA-256 lagres, og den varer i 30 dager.
import { RateLimiter } from "./rate-limit.js";
import { clientIp, getCookie, testMode } from "./http.js";

export const LOGIN_TTL_MS = 30 * 60 * 1000;
export const SESSION_TTL_S = 30 * 24 * 3600;
export const LINKS_PER_EMAIL_PER_HOUR = 3;
const ipLimit = new RateLimiter({ limit: 10, windowMs: 3600_000 });

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function randomToken() {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;

export function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

// Postkassen adressen hører til, så én person ikke kan stemme flere ganger med ulike skrivemåter av samme adresse:
// alt etter «+» er et merke, og Gmail ser bort fra punktum. Brukes bare til å sammenligne. E-post sendes alltid til
// adressen slik den er skrevet, og innloggingen skiller fortsatt adressene.
export function mailboxKey(email) {
  const at = email.lastIndexOf("@");
  let local = email.slice(0, at).toLowerCase();
  let domain = email.slice(at + 1).toLowerCase();
  if (domain === "googlemail.com") domain = "gmail.com";
  local = local.split("+")[0] || local;
  if (domain === "gmail.com") local = local.replace(/\./g, "") || local;
  return `${local}@${domain}`;
}

export function cleanName(value) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
}

// Turnstile: sjekker tokenet hos Cloudflare. I testmodus godtas bare tokenet «test-pass», uten nettverk.
export async function verifyTurnstile(env, request, token, action) {
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  if (testMode(env, request)) return token === "test-pass";
  // Lasttest mot testmiljøet (test/load/staging.mjs): et midlertidig secret LOAD_TEST_TOKEN på competition-staging, som
  // slettes etter testen. Virker bare når ENVIRONMENT er staging, aldri i drift.
  if (env.ENVIRONMENT === "staging" && typeof env.LOAD_TEST_TOKEN === "string" && env.LOAD_TEST_TOKEN.length >= 32 && token === env.LOAD_TEST_TOKEN) return true;
  if (!env.TURNSTILE_SECRET) return false;
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: clientIp(request) });
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = await res.json();
    return data.success === true && (!action || data.action === action);
  } catch {
    return false;
  }
}

// Lager en innloggingslenke og sender den. Svarer alltid likt utad, så ingen kan finne ut hvilke adresser som finnes.
// Gir { ok: true } eller { error: "limit" | "email" }.
export async function requestLoginLink(env, request, { email, name, next }) {
  if (!ipLimit.allow(clientIp(request))) return { error: "limit" };
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour')",
  ).bind(email).first("n");
  if (recent >= LINKS_PER_EMAIL_PER_HOUR) return { error: "limit" };
  const token = randomToken();
  const expires = new Date(Date.now() + LOGIN_TTL_MS).toISOString();
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, name, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), email, name, expires).run();
  const origin = new URL(request.url).origin;
  const link = `${origin}/logg-inn?t=${token}${next ? `&neste=${encodeURIComponent(next)}` : ""}`;
  try {
    await sendEmail(env, request, {
      to: email,
      subject: "Innlogging til foto- og videokonkurransen",
      text: [
        "Hei!",
        "",
        "Bruk lenken under for å logge inn i foto- og videokonkurransen til Harstad Hang- og Paragliderklubb.",
        "Lenken virker én gang og i 30 minutter.",
        "",
        link,
        "",
        "Har du ikke bedt om denne e-posten, kan du se bort fra den.",
      ].join("\n"),
    });
  } catch (err) {
    if (err instanceof EmailError) return { error: "email" };
    throw err;
  }
  return { ok: true };
}

// Bruker en innloggingslenke: gir { userId } eller null når lenken er brukt, utløpt eller ukjent.
export async function consumeLoginToken(env, token) {
  if (!TOKEN_RE.test(token ?? "")) return null;
  const hash = await sha256(token);
  // Merkes som brukt i samme setning, så to samtidige forsøk ikke begge lykkes
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE token_hash = ? AND used_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') RETURNING email, name",
  ).bind(hash).first();
  if (!row) return null;
  return { userId: await userForEmail(env, row.email, row.name) };
}

// Finner eller lager brukeren med e-postadressen. Med keepName (Google) beholdes navnet en bruker har fra før.
export async function userForEmail(env, email, name, { keepName = false } = {}) {
  const existing = await env.DB.prepare("SELECT id, name FROM users WHERE email = ?").bind(email).first();
  if (!existing) {
    const userId = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO users (id, email, name) VALUES (?, ?, ?)").bind(userId, email, name).run();
    return userId;
  }
  if (!keepName && name && name !== existing.name) {
    await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, existing.id).run();
  }
  return existing.id;
}

export async function createSession(env, userId) {
  const value = randomToken();
  const expires = new Date(Date.now() + SESSION_TTL_S * 1000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(value), userId, expires).run();
  return value;
}

// Brukeren for økten i forespørselen, eller null
export async function currentUser(env, request) {
  const value = getCookie(request, "sid");
  if (!TOKEN_RE.test(value ?? "")) return null;
  return env.DB.prepare(
    "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
  ).bind(await sha256(value)).first();
}

export async function endSession(env, request) {
  const value = getCookie(request, "sid");
  if (TOKEN_RE.test(value ?? "")) await env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(await sha256(value)).run();
}

// E-post fra konkurranse@hpgt.com (beslutning 0006). Med RESEND_API_KEY (secret) sendes den gjennom Resend, som er gratis
// opp til 100 e-poster per dag. Uten nøkkelen brukes bindingen EMAIL (Cloudflare Email Service), som krever Workers
// Paid for å sende til andre enn bekreftede adresser, og som wrangler dev skriver til filer i ende-til-ende-testene.
// konkurranse@hpgt.com er konkurransens egen adresse i Google Workspace, så svar på e-posten kommer fram til arrangøren.
// Hver e-post viser også til «Meld fra» på siden den kom fra.
export const SENDER = { email: "konkurranse@hpgt.com", name: "HPGT Konkurranse" };
const RESEND_API = "https://api.resend.com/emails";

export async function sendEmail(env, request, { to, subject, text }) {
  const host = new URL(request.url).hostname;
  const site = host === "127.0.0.1" || host === "localhost" ? "konkurranse-test.hpgt.com" : host;
  const body = `${text.trimEnd()}\n\n--\nHar du spørsmål, svar på denne e-posten eller bruk https://${site}/meld-fra.\n`;
  let code = null;
  if (env.RESEND_API_KEY && !testMode(env, request)) {
    try {
      const res = await fetch(RESEND_API, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: `${SENDER.name} <${SENDER.email}>`, to: [to], subject, text: body }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) code = `RESEND_${res.status}`;
    } catch {
      code = "RESEND_NETWORK";
    }
  } else {
    try {
      await env.EMAIL.send({ from: SENDER, to, subject, text: body });
    } catch (err) {
      // Bare feilkoden fra Email Service (for eksempel E_RECIPIENT_PLAN_RESTRICTED), aldri mottakeren eller teksten
      code = /^E_[A-Z_]+$/.test(err?.code ?? "") ? err.code : (/\b(E_[A-Z_]+)\b/.exec(err?.message ?? "")?.[1] ?? "unknown");
    }
  }
  if (code) {
    console.error(JSON.stringify({ event: "email-failed", code }));
    throw new EmailError(code);
  }
}

export class EmailError extends Error {
  constructor(code) {
    super(`E-post kunne ikke sendes (${code})`);
    this.name = "EmailError";
    this.code = code;
  }
}
