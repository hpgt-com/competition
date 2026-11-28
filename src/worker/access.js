// Cloudflare Access foran /admin, /skjerm, /kontroll og /fjernkontroll (beslutning 0002). Access slipper bare inn
// godkjente e-postadresser, men Workeren kontrollerer i tillegg JWT-en Access setter i Cf-Access-Jwt-Assertion:
// signaturen (RS256 med nøklene til teamet), utstederen, målgruppen (AUD for appen) og utløpet. Identiteten (e-posten)
// brukes i loggen.
//
// env.ACCESS_TEAM_DOMAIN: f.eks. «hpgt.cloudflareaccess.com». env.ACCESS_AUD: AUD-taggen til Access-appen.
// Mangler en av dem, er admin stengt (503).

const JWKS_TTL_MS = 3600_000;
let jwksCache = { url: "", at: 0, keys: [] };

const b64urlToBytes = (s) => {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

// Kontrollerer en JWT. jwks: [{ kid, kty, n, e, ... }]. Gir payload eller kaster en feil med en kort grunn.
export async function verifyJwt(token, { jwks, issuer, audience, now = Date.now() }) {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3) throw new Error("format");
  const header = decodeJson(parts[0]);
  if (header.alg !== "RS256") throw new Error("alg");
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("kid");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new Error("signature");
  const payload = decodeJson(parts[1]);
  if (payload.iss !== issuer) throw new Error("iss");
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(audience)) throw new Error("aud");
  const t = Math.floor(now / 1000);
  if (typeof payload.exp !== "number" || payload.exp < t) throw new Error("exp");
  if (typeof payload.nbf === "number" && payload.nbf > t + 60) throw new Error("nbf");
  return payload;
}

async function teamKeys(teamDomain) {
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  if (jwksCache.url === url && Date.now() - jwksCache.at < JWKS_TTL_MS) return jwksCache.keys;
  const res = await fetch(url);
  if (!res.ok) throw new Error("jwks");
  const keys = (await res.json()).keys ?? [];
  jwksCache = { url, at: Date.now(), keys };
  return keys;
}

// Gir { email } for en godkjent administrator, { error: 503 } når Access ikke er satt opp, ellers { error: 403 }.
// I testmodus (bare lokalt, se http.js) godtas e-posten i X-Test-Admin.
export async function accessIdentity(env, request, { testMode = false } = {}) {
  if (testMode) {
    const email = request.headers.get("x-test-admin");
    return email ? { email } : { error: 403 };
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return { error: 503 };
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return { error: 403 };
  try {
    const payload = await verifyJwt(token, {
      jwks: await teamKeys(env.ACCESS_TEAM_DOMAIN),
      issuer: `https://${env.ACCESS_TEAM_DOMAIN}`,
      audience: env.ACCESS_AUD,
    });
    if (typeof payload.email !== "string" || !payload.email) return { error: 403 };
    return { email: payload.email.toLowerCase() };
  } catch {
    return { error: 403 };
  }
}
