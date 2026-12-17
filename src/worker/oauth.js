// Innlogging med Google og Microsoft (OpenID Connect, kodeflyt med PKCE og nonce), i tillegg til lenken på e-post
// (beslutning 0006 og 0010). Appen ber bare om openid, email og profile. Svaret gir e-postadressen, som brukes på samme
// måte som adressen i en innloggingslenke: samme bruker, samme økt, og juryen kjennes igjen på adressen.
//
//   GOOGLE_CLIENT_ID / MICROSOFT_CLIENT_ID          ikke hemmelige, variabler i wrangler.jsonc. Tom = knappen vises ikke
//   GOOGLE_CLIENT_SECRET / MICROSOFT_CLIENT_SECRET  secrets på Workeren
//
// ID-tokenet hentes direkte fra tilbyderen over TLS med klienthemmeligheten, så signaturen trenger ikke sjekkes
// (OpenID Connect Core 3.1.3.7). Utsteder, mottaker, utløp, nonce og at e-posten er bekreftet, sjekkes.
//
// Microsoft (beslutning 0010): «common» tar både personlige kontoer og jobb- og skolekontoer. E-posten i tokenet er
// bare sikker når Microsoft selv eier den (personlige kontoer, tenant MSA) eller når domenet er bekreftet av eieren av
// tenanten (påstanden xms_edov, som må legges til under Token configuration). Ellers kunne en hvilken som helst
// tenant skrive inn adressen til et jurymedlem. Utstederen må være https://login.microsoftonline.com/{tid}/v2.0.
import { randomToken, sha256, TOKEN_RE, normalizeEmail, cleanName } from "./auth.js";
import { getCookie, testMode } from "./http.js";

const STATE_TTL_S = 600;
export const STATE_COOKIE = "oauth";
// Tenanten til personlige Microsoft-kontoer (outlook.com, hotmail.com, live.com)
const MSA_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";
const MS_BASE = "https://login.microsoftonline.com/common/oauth2/v2.0";

export const PROVIDERS = {
  google: {
    name: "Google",
    auth: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    clientId: (env) => env.GOOGLE_CLIENT_ID,
    secret: (env) => env.GOOGLE_CLIENT_SECRET,
    emailOk: (c) => ["https://accounts.google.com", "accounts.google.com"].includes(c.iss) && c.email_verified === true,
  },
  microsoft: {
    name: "Microsoft",
    auth: `${MS_BASE}/authorize`,
    token: `${MS_BASE}/token`,
    clientId: (env) => env.MICROSOFT_CLIENT_ID,
    secret: (env) => env.MICROSOFT_CLIENT_SECRET,
    emailOk: (c) => typeof c.tid === "string" && /^[0-9a-f-]{36}$/.test(c.tid)
      && c.iss === `https://login.microsoftonline.com/${c.tid}/v2.0`
      && (c.tid === MSA_TENANT || c.xms_edov === true || c.xms_edov === "1" || c.xms_edov === "true"),
  },
};

export const providerEnabled = (provider, env, request) => {
  const p = PROVIDERS[provider];
  return !!(p && p.clientId(env) && (p.secret(env) || testMode(env, request)));
};
export const googleEnabled = (env, request) => providerEnabled("google", env, request);
export const microsoftEnabled = (env, request) => providerEnabled("microsoft", env, request);

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
const cookiePath = (provider) => `/logg-inn/${provider}`;
const redirectUri = (provider, request) => `${new URL(request.url).origin}${cookiePath(provider)}/svar`;
// State lagres som hash sammen med tilbyderen, så et svar bare kan brukes hos den tilbyderen det ble startet for
const stateKey = (provider, state) => sha256(`${provider}:${state}`);
export const stateCookie = (provider, value, maxAge) =>
  `${STATE_COOKIE}=${value}; Path=${cookiePath(provider)}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

// Gir adressen hos tilbyderen og informasjonskapselen som binder svaret til denne nettleseren
export async function startOAuth(provider, env, request, next) {
  const p = PROVIDERS[provider];
  const state = randomToken();
  const verifier = randomToken();
  const nonce = randomToken();
  const expires = new Date(Date.now() + STATE_TTL_S * 1000).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"),
    env.DB.prepare("INSERT INTO oauth_states (state_hash, verifier, nonce, next, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await stateKey(provider, state), verifier, nonce, next, expires),
  ]);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const url = new URL(p.auth);
  for (const [k, v] of Object.entries({
    client_id: p.clientId(env),
    redirect_uri: redirectUri(provider, request),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  })) url.searchParams.set(k, v);
  return { url: url.toString(), cookie: stateCookie(provider, state, STATE_TTL_S) };
}

// Svaret fra tilbyderen. Gir { email, name, next } eller { error }.
export async function finishOAuth(provider, env, request) {
  const p = PROVIDERS[provider];
  const params = new URL(request.url).searchParams;
  const state = params.get("state") ?? "";
  if (params.get("error")) return { error: "cancelled" };
  if (!TOKEN_RE.test(state) || getCookie(request, STATE_COOKIE) !== state) return { error: "state" };
  const row = await env.DB.prepare(
    "DELETE FROM oauth_states WHERE state_hash = ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') RETURNING verifier, nonce, next",
  ).bind(await stateKey(provider, state)).first();
  if (!row) return { error: "state" };
  const code = params.get("code") ?? "";
  if (!code || code.length > 4096) return { error: "code" };

  let claims;
  try {
    claims = await exchange(p, provider, env, request, code, row.verifier);
  } catch (e) {
    console.error(JSON.stringify({ event: "oauth-login-failed", provider, error: e.message }));
    return { error: "provider" };
  }
  const email = normalizeEmail(claims.email);
  if (claims.aud !== p.clientId(env) || !(claims.exp * 1000 > Date.now()) || claims.nonce !== row.nonce
    || !p.emailOk(claims) || !email) {
    // Bare hvilken sjekk som feilet, ingen e-post eller navn
    console.error(JSON.stringify({ event: "oauth-claims-rejected", provider, email: !!email, verified: p.emailOk(claims) }));
    return { error: "claims" };
  }
  return { email, name: cleanName(claims.name) || email.split("@")[0], next: row.next };
}

async function exchange(p, provider, env, request, code, verifier) {
  // Ende-til-ende-testene når ikke tilbyderen: i testmodus er koden «test.» fulgt av påstandene i base64url
  if (testMode(env, request)) {
    if (!code.startsWith("test.")) throw new Error("testkode");
    return JSON.parse(fromB64url(code.slice(5)));
  }
  const res = await fetch(p.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: p.clientId(env),
      client_secret: p.secret(env),
      redirect_uri: redirectUri(provider, request),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const idToken = (await res.json()).id_token ?? "";
  const payload = idToken.split(".")[1];
  if (!payload) throw new Error("id_token mangler");
  return JSON.parse(fromB64url(payload));
}
