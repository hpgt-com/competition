// Innsendingen uten nettleser: filreglene, norsk tid, kontrollen av nye bidrag, e-post og navn, og Access-JWT
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFile, checkLink } from "../src/file-rules.js";
import { osloToUtc } from "../src/time.js";
import { validateNewEntry, deadlinePassed } from "../src/worker/entries.js";
import { normalizeEmail, cleanName, sha256, randomToken, TOKEN_RE } from "../src/worker/auth.js";
import { verifyJwt } from "../src/worker/access.js";
import { DEFAULT_SETTINGS } from "../src/settings.js";

const limits = { maxImageMB: 50, maxVideoMB: 4000 };

test("filer: type, størrelse, lengde og format", () => {
  assert.equal(checkFile({ category: "foto", type: "video/mp4", size: 10 }, limits).ok, false, "video i foto");
  assert.equal(checkFile({ category: "foto", type: "image/jpeg", size: 51e6 }, limits).ok, false, "for stort bilde");
  assert.equal(checkFile({ category: "foto", type: "image/jpeg", size: 5e6, width: 4000, height: 3000 }, limits).ok, true);
  assert.equal(checkFile({ category: "film", type: "video/mp4", size: 5e8, duration: 30 }, limits).ok, false, "for kort film");
  assert.equal(checkFile({ category: "film", type: "video/mp4", size: 5e8, duration: 120, width: 1920, height: 1080 }, limits).ok, true);
  assert.equal(checkFile({ category: "film", type: "video/mp4", size: 5e8, duration: 120, width: 1280, height: 720 }, limits).ok, false, "under 1080p");
  assert.equal(checkFile({ category: "reels", type: "video/mp4", size: 5e8, duration: 30, width: 1920, height: 1080 }, limits).ok, false, "liggende reel");
  assert.equal(checkFile({ category: "reels", type: "video/quicktime", size: 5e8, duration: 30, width: 1080, height: 1920 }, limits).ok, true);
  assert.equal(checkFile({ category: "film", type: "video/mp4", size: 5e9 }, limits).ok, false, "over 4 GB");
  const unknown = checkFile({ category: "film", type: "video/mp4", size: 1000 }, limits);
  assert.equal(unknown.ok, true, "ukjent lengde stopper ikke, men gir en merknad");
  assert.ok(unknown.items.some((i) => i.level === "warn"));
});

test("lenker: YouTube for film, Instagram for reels, bare https", () => {
  assert.equal(checkLink("film", "https://youtu.be/x"), null);
  assert.equal(checkLink("film", "https://www.youtube.com/watch?v=x"), null);
  assert.equal(checkLink("reels", "https://www.instagram.com/reel/x/"), null);
  assert.ok(checkLink("film", "http://youtu.be/x"));
  assert.ok(checkLink("film", "https://vimeo.com/1"));
  assert.ok(checkLink("reels", "https://youtu.be/x"));
  assert.ok(checkLink("film", "javascript:alert(1)"));
  assert.equal(checkLink("film", ""), "Legg inn lenken til YouTube (https://)", "film og reels må ha lenke, som i prototypen");
  assert.equal(checkLink("reels", ""), "Legg inn lenken til Instagram (https://)");
  assert.equal(checkLink("foto", ""), null, "valgfri for foto");
  assert.equal(checkLink("foto", "https://example.com/bilde"), null);
  assert.ok(checkLink("foto", "http://example.com/bilde"));
});

test("norsk tid med sommertid", () => {
  assert.equal(new Date(osloToUtc("2027-10-15T18:00")).toISOString(), "2027-10-15T16:00:00.000Z", "sommertid (UTC+2)");
  assert.equal(new Date(osloToUtc("2027-11-20T23:59")).toISOString(), "2027-11-20T22:59:00.000Z", "vintertid (UTC+1)");
  assert.ok(Number.isNaN(osloToUtc("15.10.2027")));
  assert.equal(deadlinePassed(DEFAULT_SETTINGS, Date.parse("2027-10-15T15:59:59Z")), false);
  assert.equal(deadlinePassed(DEFAULT_SETTINGS, Date.parse("2027-10-15T16:00:01Z")), true);
});

const good = { category: "foto", title: " Lys ", consent: true, file: { name: "a/b.jpg", type: "image/jpeg", size: 1000 } };

test("nytt bidrag: renses og kontrolleres", () => {
  const r = validateNewEntry(good, DEFAULT_SETTINGS);
  assert.equal(r.entry.title, "Lys");
  assert.equal(r.entry.file.name, "a_b.jpg", "ingen skråstrek i filnavnet");
  assert.match(validateNewEntry({ ...good, consent: false }, DEFAULT_SETTINGS).error, /godta reglene/);
  assert.match(validateNewEntry({ ...good, title: "  " }, DEFAULT_SETTINGS).error, /tittel/);
  assert.match(validateNewEntry({ ...good, category: "x" }, DEFAULT_SETTINGS).error, /kategori/);
  assert.ok(validateNewEntry({ ...good, file: { ...good.file, type: "text/html" } }, DEFAULT_SETTINGS).error);
  assert.ok(validateNewEntry({ ...good, file: { ...good.file, size: -1 } }, DEFAULT_SETTINGS).error);
  assert.ok(validateNewEntry(null, DEFAULT_SETTINGS).error);
  assert.equal(validateNewEntry({ ...good, title: "x".repeat(500) }, DEFAULT_SETTINGS).entry.title.length, 120);
});

test("e-post, navn og tokens", async () => {
  assert.equal(normalizeEmail(" Kari@Example.COM "), "kari@example.com");
  for (const bad of ["", "kari", "a@b", "a b@c.no", "<a@b.no>", "a@b.no\nBcc: x@y.no"]) assert.equal(normalizeEmail(bad), null, bad);
  assert.equal(cleanName("  Kari\u0000  Nordmann \n"), "Kari Nordmann");
  assert.match(randomToken(), TOKEN_RE);
  assert.notEqual(randomToken(), randomToken());
  assert.equal(await sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

// En Access-JWT signert med en nøkkel testen lager selv
async function signedJwt(payload, { kid = "k1" } = {}) {
  const keys = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = enc({ alg: "RS256", kid });
  const body = enc(payload);
  const sig = Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(`${head}.${body}`))).toString("base64url");
  const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid };
  return { token: `${head}.${body}.${sig}`, jwks: [jwk] };
}

test("Access-JWT: signatur, utsteder, målgruppe og utløp", async () => {
  const now = Date.now();
  const base = { iss: "https://hpgt.cloudflareaccess.com", aud: ["aud1"], email: "a@hpgt.com", exp: Math.floor(now / 1000) + 60 };
  const opts = (jwks) => ({ jwks, issuer: "https://hpgt.cloudflareaccess.com", audience: "aud1", now });
  const ok = await signedJwt(base);
  assert.equal((await verifyJwt(ok.token, opts(ok.jwks))).email, "a@hpgt.com");
  for (const [why, change] of [["iss", { iss: "https://evil.cloudflareaccess.com" }], ["aud", { aud: ["other"] }], ["exp", { exp: Math.floor(now / 1000) - 1 }]]) {
    const t = await signedJwt({ ...base, ...change });
    await assert.rejects(verifyJwt(t.token, opts(t.jwks)), new RegExp(why));
  }
  const other = await signedJwt(base);
  await assert.rejects(verifyJwt(ok.token, opts(other.jwks)), /signature/, "feil nøkkel");
  const [h, b] = ok.token.split(".");
  await assert.rejects(verifyJwt(`${h}.${b}.`, opts(ok.jwks)), /signature/);
  await assert.rejects(verifyJwt("a.b", opts(ok.jwks)), /format/);
});

test("reels: maks lengde fra innstillingen reelsMaxSec", () => {
  const reel = (duration) => ({ category: "reels", type: "video/mp4", size: 5e8, duration, width: 1080, height: 1920 });
  const withMax = { ...limits, reelsMaxSec: 45 };
  assert.equal(checkFile(reel(45), withMax).ok, true);
  assert.equal(checkFile(reel(46), withMax).ok, false, "over maks");
  assert.equal(checkFile(reel(14), withMax).ok, false, "under 15 sekunder");
  assert.match(checkFile(reel(60), withMax).items.map((i) => i.text).join(" "), /skal være 15–45 sekunder/);
  assert.equal(checkFile(reel(45.4), withMax).ok, true, "sammenlignes avrundet, som lengden vises");
  assert.equal(checkFile(reel(60), limits).ok, true, "filreglene alene (uten reelsMaxSec) har grensen fra prototypen, 90 sekunder");
  assert.equal(DEFAULT_SETTINGS.reelsMaxSec, 45);
});
