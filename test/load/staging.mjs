// Lasttest for stemmingen i salen mot testmiljøet (konkurranse-test.hpgt.com), for generalprøven. Simulerer mobilene i
// salen: hver mobil stemmer én gang i hver kategori som er åpen, og 30 % ombestemmer seg. Alle stemmene kommer fra
// samme IP, som når salen deler nett.
//
// Turnstile kan ikke løses av et skript. Testen bruker derfor et midlertidig secret LOAD_TEST_TOKEN (minst 32 tegn) på
// Workeren competition-staging, som bare godtas i testmiljøet (src/worker/auth.js). Slett det etter testen:
//
//   npx wrangler secret put LOAD_TEST_TOKEN --env staging
//   LOAD_TEST_TOKEN=… NODE_USE_ENV_PROXY=1 node test/load/staging.mjs --kode 123456 --mobiler 150 --sekunder 20
//   npx wrangler secret delete LOAD_TEST_TOKEN --env staging
//
// Koden for salen står på storskjermen. Stemmingen må være åpnet i kategoriene som testes (--kategorier foto,film,reels).
// Skriver hvor mange stemmer som ble godtatt per bidrag, så tallene kan sammenlignes med Kåring og hall_tallies.
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const origin = arg("origin", "https://konkurranse-test.hpgt.com");
const code = String(arg("kode", "")).replace(/\D/g, "");
const phones = Number(arg("mobiler", 150));
const seconds = Number(arg("sekunder", 20));
const cats = String(arg("kategorier", "foto,film,reels")).split(",");
const token = process.env.LOAD_TEST_TOKEN ?? "";
if (code.length !== 6 || token.length < 32) {
  console.error("Bruk: LOAD_TEST_TOKEN=… node test/load/staging.mjs --kode 123456 [--mobiler 150] [--sekunder 20] [--kategorier foto,film,reels]");
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => (a.length ? Math.round([...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))]) : null);
const count = (arr) => arr.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});

// Bidragene i hver kategori fra stemmesiden (knappene har ID-en som verdi)
async function entries(cat) {
  const page = await (await fetch(`${origin}/stem?kat=${cat}`)).text();
  const ids = [...page.matchAll(/name="entry" value="([0-9a-f-]{36})"/g)].map((m) => m[1]);
  const titles = [...page.matchAll(/<h3 aria-level="2">([^<]+)/g)].map((m) => m[1].trim());
  return ids.map((id, i) => ({ id, title: titles[i] ?? id }));
}

async function vote(cookie, entry, withToken) {
  const t = performance.now();
  const headers = { origin, "content-type": "application/x-www-form-urlencoded" };
  if (cookie) headers.cookie = cookie;
  const body = new URLSearchParams({ code, entry, ...(withToken ? { "cf-turnstile-response": token } : {}) });
  try {
    const r = await fetch(`${origin}/stem`, { method: "POST", redirect: "manual", headers, body });
    const loc = decodeURIComponent(r.headers.get("location") ?? `status ${r.status}`);
    const sid = (r.headers.getSetCookie?.() ?? []).find((x) => x.startsWith("s="))?.split(";")[0];
    return { ok: loc.includes("stemt="), why: loc.includes("stemt=") ? "stemt" : loc.replace(/^.*feil=/, ""), ms: performance.now() - t, cookie: sid ?? cookie };
  } catch (e) {
    return { ok: false, why: `nettverk: ${e.cause?.code ?? e.message}`, ms: performance.now() - t, cookie };
  }
}

const lists = Object.fromEntries(await Promise.all(cats.map(async (c) => [c, await entries(c)])));
for (const c of cats) if (!lists[c].length) throw new Error(`Fant ingen bidrag i ${c}`);
// Noen bidrag er mer populære enn andre, så avsløringen blir spennende: vekt i + 1
const pick = (list, k) => {
  const total = (list.length * (list.length + 1)) / 2;
  let x = (k * 7919) % total;
  for (let i = 0; i < list.length; i++) if ((x -= i + 1) < 0) return list[i];
  return list[list.length - 1];
};

const expected = Object.fromEntries(cats.map((c) => [c, {}]));
const results = [];
const t0 = performance.now();
await Promise.all(Array.from({ length: phones }, async (_, k) => {
  await sleep(Math.random() * seconds * 1000);
  let cookie = null;
  for (const [ci, c] of cats.entries()) {
    const first = pick(lists[c], k + ci * 31);
    const a = await vote(cookie, first.id, !cookie);
    cookie = a.cookie;
    results.push(a);
    let final = a.ok ? first : null;
    if (a.ok && k % 10 < 3) {
      await sleep(300 + Math.random() * 1500);
      const other = lists[c][(lists[c].indexOf(first) + 1) % lists[c].length];
      const b = await vote(cookie, other.id, false);
      results.push(b);
      if (b.ok) final = other;
    }
    if (final) expected[c][final.title] = (expected[c][final.title] ?? 0) + 1;
    await sleep(200 + Math.random() * 800);
  }
}));

const ms = results.map((r) => r.ms);
const out = {
  origin,
  phones,
  categories: cats,
  requests: results.length,
  accepted: results.filter((r) => r.ok).length,
  outcomes: count(results.map((r) => r.why)),
  latencyMs: { p50: pct(ms, 50), p95: pct(ms, 95), p99: pct(ms, 99), max: pct(ms, 100) },
  wallSeconds: Math.round((performance.now() - t0) / 100) / 10,
  expectedVotes: Object.fromEntries(cats.map((c) => [c, { total: Object.values(expected[c]).reduce((a, b) => a + b, 0), ...expected[c] }])),
};
console.log(JSON.stringify(out, null, 1));
process.exit(out.accepted === results.length ? 0 : 1);
