// Innlogging med Google (OpenID Connect, kodeflyt med PKCE og nonce), i tillegg til lenken på e-post (beslutning 0006).
// Appen ber bare om openid, email og profile. Svaret fra Google gir e-postadressen, som brukes på samme måte som
// adressen i en innloggingslenke: samme bruker, samme økt, og juryen kjennes igjen på adressen.
//
//   GOOGLE_CLIENT_ID      ikke hemmelig, variabel i wrangler.jsonc
//   GOOGLE_CLIENT_SECRET  secret på Workeren
//
// ID-tokenet hentes direkte fra Google over TLS med klienthemmeligheten, så signaturen trenger ikke sjekkes (OpenID
// Connect Core 3.1.3.7). Utsteder, mottaker, utløp, nonce og at e-posten er bekreftet, sjekkes.
import { randomToken, sha256, TOKEN_RE, normalizeEmail, cleanName } from "./auth.js";
import { getCookie, testMode } from "./http.js";

export const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const STATE_TTL_S = 600;
export const STATE_COOKIE = "oauth";
const COOKIE_PATH = "/logg-inn/google";

export const googleEnabled = (env, request) => !!(env.GOOGLE_CLIENT_ID && (env.GOOGLE_CLIENT_SECRET || testMode(env, request)));

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
const redirectUri = (request) => `${new URL(request.url).origin}${COOKIE_PATH}/svar`;
export const stateCookie = (value, maxAge) => `${STATE_COOKIE}=${value}; Path=${COOKIE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

// Gir adressen hos Google og informasjonskapselen som binder svaret til denne nettleseren
export async function startGoogle(env, request, next) {
  const state = randomToken();
  const verifier = randomToken();
  const nonce = randomToken();
  const expires = new Date(Date.now() + STATE_TTL_S * 1000).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"),
    env.DB.prepare("INSERT INTO oauth_states (state_hash, verifier, nonce, next, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await sha256(state), verifier, nonce, next, expires),
  ]);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const url = new URL(GOOGLE_AUTH);
  for (const [k, v] of Object.entries({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(request),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  })) url.searchParams.set(k, v);
  return { url: url.toString(), cookie: stateCookie(state, STATE_TTL_S) };
}

// Svaret fra Google. Gir { email, name, next } eller { error }.
export async function finishGoogle(env, request) {
  const params = new URL(request.url).searchParams;
  const state = params.get("state") ?? "";
  if (params.get("error")) return { error: "cancelled" };
  if (!TOKEN_RE.test(state) || getCookie(request, STATE_COOKIE) !== state) return { error: "state" };
  const row = await env.DB.prepare(
    "DELETE FROM oauth_states WHERE state_hash = ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') RETURNING verifier, nonce, next",
  ).bind(await sha256(state)).first();
  if (!row) return { error: "state" };
  const code = params.get("code") ?? "";
  if (!code || code.length > 2048) return { error: "code" };

  let claims;
  try {
    claims = await exchange(env, request, code, row.verifier);
  } catch (e) {
    console.error(JSON.stringify({ event: "google-login-failed", error: e.message }));
    return { error: "google" };
  }
  const email = normalizeEmail(claims.email);
  if (!ISSUERS.includes(claims.iss) || claims.aud !== env.GOOGLE_CLIENT_ID || !(claims.exp * 1000 > Date.now())
    || claims.nonce !== row.nonce || claims.email_verified !== true || !email) return { error: "claims" };
  return { email, name: cleanName(claims.name) || email.split("@")[0], next: row.next };
}

async function exchange(env, request, code, verifier) {
  // Ende-til-ende-testene når ikke Google: i testmodus er koden «test.» fulgt av påstandene i base64url
  if (testMode(env, request)) {
    if (!code.startsWith("test.")) throw new Error("testkode");
    return JSON.parse(fromB64url(code.slice(5)));
  }
  const res = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(request),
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
