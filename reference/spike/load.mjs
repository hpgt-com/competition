// Last- og misbrukstester mot spiken (wrangler dev på 127.0.0.1:8787).
// Kjør: node load.mjs > results.json
import { Pool, request } from "undici";
import WebSocket from "ws";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const ORIGIN = BASE;
const ADMIN = "test-admin";
const pool = new Pool(BASE, { connections: 256, pipelining: 1 });
const ENTRIES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const CODE = "4821";
const out = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1); };
const lat = (a) => ({ n: a.length, p50: pct(a, 50), p95: pct(a, 95), p99: pct(a, 99), max: a.length ? +Math.max(...a).toFixed(1) : null });
const count = (arr) => arr.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});

async function admin(action, body = {}) {
  const r = await request(`${BASE}/admin/${action}`, { method: "POST", headers: { "x-admin": ADMIN }, body: JSON.stringify(body) });
  return r.body.json();
}
async function fresh() { await admin("setup", { entries: ENTRIES, code: CODE }); await admin("open"); }

async function vote({ ip = "10.0.0.1", cookie, code = CODE, entry, token = "pass", origin = ORIGIN, body, ct = "application/x-www-form-urlencoded" }) {
  const t = performance.now();
  const headers = { origin, accept: "application/json", "content-type": ct, "x-test-ip": ip };
  if (cookie) headers.cookie = cookie;
  if (!origin) delete headers.origin;
  let r;
  try {
    r = await pool.request({ path: "/stem", method: "POST", headers, body: body ?? new URLSearchParams({ code, entry, "cf-turnstile-response": token }).toString() });
    await r.body.dump();
  } catch (e) { return { status: `avbrutt (${e.code || e.message})`, ms: performance.now() - t, cookie }; }
  const sc = r.headers["set-cookie"];
  return { status: r.statusCode, ms: performance.now() - t, cookie: sc ? sc.split(";")[0] : cookie };
}

function openWs(path, { ip = "10.0.0.1", headers = {} } = {}) {
  return new Promise((res) => {
    const ws = new WebSocket(BASE.replace("http", "ws") + path, { headers: { origin: ORIGIN, "x-test-ip": ip, ...headers } });
    ws.on("open", () => res({ ws, ok: true }));
    ws.on("unexpected-response", (_q, r) => res({ ok: false, status: r.statusCode }));
    ws.on("error", () => res({ ok: false, status: "error" }));
  });
}

async function runPool(n, conc, fn) {
  let i = 0;
  const res = new Array(n);
  await Promise.all(Array.from({ length: conc }, async () => { while (i < n) { const k = i++; res[k] = await fn(k); } }));
  return res;
}

// 1. Salen: 150 mobiler bak samme IP, alle stemmer i løpet av fem sekunder, 30 % ombestemmer seg
async function hall(n, ip = "10.0.0.1", spreadMs = 5000, label) {
  await fresh();
  const screen = await openWs("/ws/skjerm", { headers: { "x-admin": ADMIN } });
  let screenMsgs = 0, lastScreen = null;
  screen.ws.on("message", (m) => { screenMsgs++; lastScreen = JSON.parse(m.toString()); });
  const ipOf = (k) => (typeof ip === "function" ? ip(k) : ip);
  const sockets = await runPool(n, 100, (k) => openWs("/ws/stem", { ip: ipOf(k) }));
  let voterMsgs = 0; sockets.forEach((x) => x.ok && x.ws.on("message", () => voterMsgs++));
  const expected = {};
  const t0 = performance.now();
  const results = await Promise.all(Array.from({ length: n }, async (_, k) => {
    await sleep(Math.random() * spreadMs);
    const first = ENTRIES[k % ENTRIES.length];
    const a = await vote({ ip: ipOf(k), entry: first });
    let fin = first, b = null;
    if (k % 10 < 3) { await sleep(300 + Math.random() * 1500); fin = ENTRIES[(k + 3) % ENTRIES.length]; b = await vote({ ip: ipOf(k), cookie: a.cookie, entry: fin, token: "" }); }
    const ok = a.status === 200 && (!b || b.status === 200);
    if (a.status === 200) expected[b && b.status === 200 ? fin : first] = (expected[b && b.status === 200 ? fin : first] || 0) + 1;
    return { a, b, ok };
  }));
  const wall = performance.now() - t0;
  await sleep(600);
  const st = await admin("close");
  await sleep(400);
  const all = results.flatMap((r) => [r.a, r.b].filter(Boolean));
  const tallyOk = ENTRIES.every((e) => (st.tally[e] || 0) === (expected[e] || 0));
  const screenOk = lastScreen && ENTRIES.every((e) => lastScreen.tally[e] === st.tally[e]);
  sockets.forEach((s) => s.ok && s.ws.close()); screen.ws.close();
  out[label] = {
    voters: n, sameIp: typeof ip === "function" ? "ulike" : ip, messagesToVoterPhones: voterMsgs, requests: all.length, statuses: count(all.map((x) => x.status)),
    latencyMs: lat(all.map((x) => x.ms)), wallMs: Math.round(wall),
    socketsOpen: sockets.filter((s) => s.ok).length, socketsRejected: count(sockets.filter((s) => !s.ok).map((s) => s.status)),
    tallyMatchesExpected: tallyOk, screenMatchesFinal: !!screenOk, screenUpdates: screenMsgs, votersSeenByServer: st.voters, rows: st.rows, stats: st.stats,
  };
}

// 2. Gjennomstrømning: mange ulike mobiler (ulike IP), 200 samtidige, så fort det går
async function throughput(n, conc) {
  await fresh();
  const t0 = performance.now();
  const res = await runPool(n, conc, (k) => vote({ ip: `100.64.${(k >> 8) & 255}.${k & 255}`, entry: ENTRIES[k % 8] }));
  const s = (performance.now() - t0) / 1000;
  const st = await admin("close");
  out.throughput = { votes: n, concurrency: conc, seconds: +s.toFixed(2), votesPerSecond: Math.round(n / s), statuses: count(res.map((r) => r.status)), latencyMs: lat(res.map((r) => r.ms)), rows: st.rows, allCounted: st.rows === res.filter((r) => r.status === 200).length };
}

// 3. Mange samtidige WebSocket-forbindelser og taket per IP og totalt
async function sockets() {
  await fresh();
  const perIp = await runPool(700, 100, () => openWs("/ws/stem", { ip: "10.9.9.9" }));
  const many = await runPool(1500, 100, (k) => openWs("/ws/stem", { ip: `100.65.${k >> 8}.${k & 255}` }));
  const st = await admin("state");
  const openCount = [...perIp, ...many].filter((s) => s.ok).length;
  out.sockets = {
    sameIpTried: 700, sameIpOpen: perIp.filter((s) => s.ok).length, sameIpRejected: count(perIp.filter((s) => !s.ok).map((s) => s.status)),
    otherIpsTried: 1500, otherIpsOpen: many.filter((s) => s.ok).length, otherRejected: count(many.filter((s) => !s.ok).map((s) => s.status)),
    totalOpen: openCount, serverCount: st.voters,
  };
  // En klient som spammer meldinger blir kastet ut
  const spam = perIp.find((s) => s.ok);
  const closed = await new Promise((res) => { spam.ws.on("close", (c) => res(c)); for (let i = 0; i < 20; i++) spam.ws.send("x".repeat(10)); setTimeout(() => res("still open"), 2000); });
  const big = many.find((s) => s.ok);
  const closedBig = await new Promise((res) => { big.ws.on("close", (c) => res(c)); big.ws.send("x".repeat(5000)); setTimeout(() => res("still open"), 2000); });
  out.sockets.spamClientClosedWith = closed; out.sockets.oversizedMessageClosedWith = closedBig;
  [...perIp, ...many].forEach((s) => s.ok && s.ws.close());
  await sleep(500);
}

// 4. Gjetting av koden fra utsiden mens salen stemmer
async function bruteForce() {
  await fresh();
  const guesses = [...Array(10000).keys()].map((x) => String(x).padStart(4, "0")).sort(() => Math.random() - 0.5);
  const legit = [];
  const t0 = performance.now();
  const attack = runPool(3000, 50, (k) => vote({ ip: "203.0.113.66", code: guesses[k], entry: "a" }));
  const legitRun = runPool(150, 20, async (k) => { const r = await vote({ ip: "10.0.0.1", entry: ENTRIES[k % 8] }); legit.push(r); return r; });
  const [a] = await Promise.all([attack, legitRun]);
  const st = await admin("close");
  const correctGuessed = guesses.slice(0, 3000).indexOf(CODE);
  out.bruteForce = {
    attackerRequests: 3000, attackerStatuses: count(a.map((r) => r.status)), attackerAccepted: a.filter((r) => r.status === 200).length,
    correctCodeWasInFirst3000: correctGuessed >= 0, codeAttemptsBeforeBlock: a.filter((r) => r.status === 403).length,
    legitStatuses: count(legit.map((r) => r.status)), legitLatencyMs: lat(legit.map((r) => r.ms)), seconds: +((performance.now() - t0) / 1000).toFixed(2), rows: st.rows,
  };
}

// 5. Roboter uten Turnstile, og én mobil som prøver å stemme mange ganger
async function stuffing() {
  await fresh();
  const bots = await runPool(1000, 100, (k) => vote({ ip: `198.51.100.${k & 255}`, entry: "h", token: k % 2 ? "" : "fake-token" }));
  const first = await vote({ ip: "10.0.0.2", entry: "a" });
  const again = await runPool(50, 10, () => vote({ ip: "10.0.0.2", cookie: first.cookie, entry: "b" }));
  const forged = await runPool(200, 50, (k) => vote({ ip: "10.0.0.3", cookie: `s=${"f".repeat(60)}${String(k).padStart(4, "0")}`, entry: "h", token: "" }));
  const st = await admin("close");
  out.stuffing = {
    botsWithoutTurnstile: count(bots.map((r) => r.status)), oneDeviceRepeated: count(again.map((r) => r.status)), forgedCookiesWithoutTurnstile: count(forged.map((r) => r.status)),
    finalTally: st.tally, rows: st.rows,
  };
}

// 6. Ugyldige forespørsler: feil metode, opprinnelse, type, størrelse, kategori, stengt
async function malformed() {
  await fresh();
  const r = {};
  r.hugeBody = (await vote({ entry: "a", body: "code=4821&entry=a&x=" + "x".repeat(1_000_000) })).status;
  r.foreignOrigin = (await vote({ entry: "a", origin: "https://evil.example" })).status;
  r.noOrigin = (await vote({ entry: "a", origin: null })).status;
  r.wrongType = (await vote({ entry: "a", ct: "text/plain" })).status;
  r.unknownEntry = (await vote({ entry: "zzz" })).status;
  r.putMethod = (await pool.request({ path: "/stem", method: "PUT", headers: { origin: ORIGIN } }).then(async (x) => (await x.body.dump(), x.statusCode)));
  r.adminWithoutToken = (await request(`${BASE}/admin/open`, { method: "POST" }).then(async (x) => (await x.body.dump(), x.statusCode)));
  r.screenWithoutToken = (await openWs("/ws/skjerm")).status;
  r.wsForeignOrigin = (await openWs("/ws/stem", { headers: { origin: "https://evil.example" } })).status;
  await admin("close");
  r.voteWhenClosed = (await vote({ entry: "a" })).status;
  const st = await admin("state");
  r.rowsAfter = st.rows;
  out.malformed = r;
}

// 7. Søppelflom mot endepunktet (feil opprinnelse) mens salen stemmer
async function flood() {
  await fresh();
  const legit = [];
  const t0 = performance.now();
  const junk = runPool(20000, 200, (k) => vote({ ip: `192.0.2.${k & 255}`, entry: "a", origin: "https://evil.example" }));
  const legitRun = runPool(150, 20, async (k) => { await sleep(Math.random() * 2000); const r = await vote({ ip: "10.0.0.1", entry: ENTRIES[k % 8] }); legit.push(r); return r; });
  const [j] = await Promise.all([junk, legitRun]);
  const s = (performance.now() - t0) / 1000;
  const st = await admin("close");
  out.flood = { junkRequests: 20000, seconds: +s.toFixed(2), junkPerSecond: Math.round(20000 / s), junkStatuses: count(j.map((r) => r.status)), legitStatuses: count(legit.map((r) => r.status)), legitLatencyMs: lat(legit.map((r) => r.ms)), rows: st.rows };
}

const only = process.argv[2];
const steps = { hall150: () => hall(150, "10.0.0.1", 5000, "hall150"), hall400: () => hall(400, "10.0.0.1", 5000, "hall400"), throughput: () => throughput(5000, 200), fanout: () => hall(1800, (k) => `100.66.${k >> 8}.${k & 255}`, 8000, "fanout1800"), sockets, bruteForce, stuffing, malformed, flood };
for (const [k, f] of Object.entries(steps)) { if (only && only !== k) continue; const t = performance.now(); await f(); process.stderr.write(`${k} ferdig på ${Math.round(performance.now() - t)} ms\n`); }
out.machine = { cpus: (await import("node:os")).cpus().length, node: process.version };
console.log(JSON.stringify(out, null, 1));
await pool.close();
process.exit(0);
