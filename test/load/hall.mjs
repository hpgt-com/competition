// Lasttester for stemmingen i salen mot appen lokalt (wrangler dev i testmodus), etter scenarioene i spiken
// (reference/spike/). Kjøres før kåringen og etter endringer i stemmingen: npm run test:load
//
//  hall150, hall400  hele salen bak samme IP stemmer i løpet av 5 s, og 30 % ombestemmer seg. Tellingen skal være nøyaktig.
//  throughput        2000 mobiler på hver sin IP stemmer så fort det går, 200 samtidig
//  bruteForce        én IP gjetter koden mens salen stemmer: stoppes, salen merker det ikke
//  malformed         feil metode, opprinnelse, innholdstype og størrelse, og stemme etter at salen er stengt
//
// Skriver resultatet som JSON og avslutter med kode 1 hvis noe er feil.
import { startServer } from "../e2e/server.mjs";

const N_ENTRIES = 8;
const ids = Array.from({ length: N_ENTRIES }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`);
const seed = [
  "INSERT INTO users (id, email, name) VALUES ('u1', 'last@example.com', 'Last')",
  ...ids.map((id, i) => `INSERT INTO entries (id, user_id, category, title, status, file_key, file_name, file_type, file_size, part_size, consent_at)
    VALUES ('${id}', 'u1', 'foto', 'Bidrag ${i + 1}', 'approved', 'k${i}', 'f.png', 'image/png', 1, 1, 'nå')`),
].join("; ");

const pct = (a, p) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))].toFixed(1) : null);
const lat = (a) => ({ n: a.length, p50: pct(a, 50), p95: pct(a, 95), p99: pct(a, 99) });
const count = (arr) => arr.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const out = {};
  let failed = false;
  const check = (ok, what) => {
    if (!ok) {
      failed = true;
      console.error(`FEIL: ${what}`);
    }
  };

  for (const [name, voters, spread, ipOf] of [
    ["hall150", 150, 5000, () => "10.0.0.1"],
    ["hall400", 400, 5000, () => "10.0.0.1"],
    ["throughput", 2000, 0, (k) => `10.1.${k >> 8}.${k & 255}`],
  ]) {
    const server = await startServer({ seedSql: seed });
    const { origin } = server;
    const cmd = async (action, args = {}) => {
      const r = await fetch(`${origin}/api/show`, { method: "POST", headers: { origin, "content-type": "application/json", "x-test-admin": "last@example.com" }, body: JSON.stringify({ action, ...args }) });
      return r.json();
    };
    await cmd("prepare");
    const { code } = await cmd("open");
    const vote = async ({ ip, cookie, entry, c = code, token = "test-pass" }) => {
      const t = performance.now();
      const headers = { origin, "content-type": "application/x-www-form-urlencoded", "x-test-ip": ip };
      if (cookie) headers.cookie = cookie;
      try {
        const r = await fetch(`${origin}/stem`, { method: "POST", redirect: "manual", headers, body: new URLSearchParams({ code: c, entry, "cf-turnstile-response": token }) });
        const loc = r.headers.get("location") ?? "";
        const sid = (r.headers.getSetCookie?.() ?? []).find((x) => x.startsWith("s="))?.split(";")[0];
        return { ok: loc.includes("stemt="), loc, ms: performance.now() - t, cookie: sid ?? cookie };
      } catch (e) {
        return { ok: false, loc: `avbrutt ${e.code ?? e.message}`, ms: performance.now() - t, cookie };
      }
    };

    // Én angriper gjetter koden mens salen stemmer (bare i hall150)
    const attack = name === "hall150"
      ? (async () => {
          const res = [];
          for (let i = 0; i < 200; i++) res.push((await vote({ ip: "66.6.6.6", entry: ids[0], c: String(100000 + i) })).loc.replace(/=.*/, ""));
          return count(res);
        })()
      : null;

    const expected = {};
    const t0 = performance.now();
    const conc = name === "throughput" ? 200 : voters;
    let next = 0;
    const results = [];
    await Promise.all(Array.from({ length: conc }, async () => {
      while (next < voters) {
        const k = next++;
        await sleep(Math.random() * spread);
        const first = ids[k % N_ENTRIES];
        const a = await vote({ ip: ipOf(k), entry: first });
        let final = first;
        let b = null;
        if (a.ok && k % 10 < 3) {
          await sleep(300 + Math.random() * 1500);
          final = ids[(k + 3) % N_ENTRIES];
          b = await vote({ ip: ipOf(k), cookie: a.cookie, entry: final, token: "" });
          if (!b.ok) final = first;
        }
        if (a.ok) expected[final] = (expected[final] ?? 0) + 1;
        results.push(a, ...(b ? [b] : []));
      }
    }));
    const wall = performance.now() - t0;

    // Avsløringen starter: salen stenges, og tallene lagres i D1
    for (let i = 0; i <= N_ENTRIES + 1; i++) await cmd("next");
    const late = await vote({ ip: "10.9.9.9", entry: ids[0] });
    const saved = Object.fromEntries((await server.sql("SELECT entry_id, votes FROM hall_tallies")).map((r) => [r.entry_id, r.votes]));
    const exact = ids.every((id) => (saved[id] ?? 0) === (expected[id] ?? 0));
    out[name] = {
      voters,
      accepted: results.filter((r) => r.ok).length,
      statuses: count(results.map((r) => r.loc.replace(/\?.*?=(.{0,40}).*/, "?$1"))),
      latencyMs: lat(results.map((r) => r.ms)),
      wallMs: Math.round(wall),
      tallyMatchesExpected: exact,
      closedAfterReveal: !late.ok,
      ...(attack ? { bruteForce: await attack } : {}),
    };
    check(exact, `${name}: tellingen i D1 stemmer ikke med de godtatte stemmene`);
    check(!late.ok, `${name}: stemme ble godtatt etter at avsløringen startet`);
    check(results.filter((r) => r.ok).length >= voters * 0.99, `${name}: under 99 % av mobilene fikk stemt`);
    if (attack) check(!JSON.stringify(out[name].bruteForce).includes("stemt"), "bruteForce: en gjettet kode ble godtatt");

    if (name === "hall150") {
      const bad = async (init) => (await fetch(`${origin}/stem`, { redirect: "manual", ...init })).status;
      out.malformed = {
        put: await bad({ method: "PUT" }),
        noOrigin: await bad({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "a=1" }),
        otherOrigin: await bad({ method: "POST", headers: { origin: "https://evil.example", "content-type": "application/x-www-form-urlencoded" }, body: "a=1" }),
        json: await bad({ method: "POST", headers: { origin, "content-type": "application/json" }, body: "{}" }),
        tooBig: await bad({ method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" }, body: "a=" + "x".repeat(10_000) }),
      };
      check(out.malformed.put === 405 && out.malformed.noOrigin === 403 && out.malformed.otherOrigin === 403 && out.malformed.json === 415 && out.malformed.tooBig === 413, "malformed: feil statuskode");
    }
    await server.close();
  }
  console.log(JSON.stringify(out, null, 1));
  process.exit(failed ? 1 : 0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
