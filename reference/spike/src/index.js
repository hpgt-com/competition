// Spike av stemmingen på konkurranse.hpgt.com: Worker foran ett Durable Object per avstemning («rom»).
// Formålet er å måle hva løsningen tåler og at beskyttelsene virker. Ikke produksjonskode.
import { DurableObject } from "cloudflare:workers";

const MAX_BODY = 2048; // byte; et stemmeskjema er under 200
const MAX_VOTER_SOCKETS = 2000; // per rom
const MAX_SOCKETS_PER_IP = 600; // hele salen deler ofte én IP bak wifi-ruteren (NAT)
const LIMITS = {
  badCodePerIp: { n: 20, ms: 60_000 }, // feil kode
  votesPerSession: { n: 6, ms: 10_000 }, // stemmer og endringer fra én mobil
  requestsPerIp: { n: 600, ms: 10_000 }, // alle stemmer fra én IP (salen bak NAT)
};
const BROADCAST_MS = 250; // storskjermen oppdateres maks fire ganger i sekundet

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const clientIp = (req, env) =>
  (env.DEV === "1" && req.headers.get("x-test-ip")) || req.headers.get("cf-connecting-ip") || "0.0.0.0";

function getCookie(req, name) {
  const c = req.headers.get("cookie") || "";
  const m = c.match(new RegExp(`(?:^|;\\s*)${name}=([A-Za-z0-9_-]{20,64})`));
  return m ? m[1] : null;
}

// Leser kroppen med tak, uavhengig av Content-Length (som kan mangle eller lyve)
async function readLimited(req, max) {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

async function verifyTurnstile(token, ip, env) {
  if (!token || token.length > 2048) return false;
  if (env.DEV === "1") return token === "pass";
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
  });
  const d = await r.json();
  return d.success === true && d.action === "vote";
}

const sameOrigin = (req) => {
  const o = req.headers.get("origin");
  return o !== null && o === new URL(req.url).origin;
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const room = env.ROOM.get(env.ROOM.idFromName("hall"));
    const ip = clientIp(req, env);

    if (url.pathname === "/stem") {
      if (req.method === "GET")
        return new Response(
          `<!doctype html><meta charset="utf-8"><title>Stem</title><form method="post"><label>Kode <input name="code" inputmode="numeric"></label><select name="entry"><option>a</option><option>b</option></select><button>Stem</button></form>`,
          { headers: { "content-type": "text/html; charset=utf-8" } },
        );
      if (req.method !== "POST") return json(405, { error: "method" }, { allow: "GET, POST" });
      if (!sameOrigin(req)) return json(403, { error: "origin" });
      const ct = req.headers.get("content-type") || "";
      if (!ct.startsWith("application/x-www-form-urlencoded")) return json(415, { error: "type" });
      const text = await readLimited(req, MAX_BODY);
      if (text === null) return json(413, { error: "size" });
      const f = new URLSearchParams(text);
      let sid = getCookie(req, "s");
      const fresh = !sid;
      if (fresh) sid = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
      // Turnstile bare første gang en mobil stemmer; senere endringer bruker økten
      const needsCheck = fresh || !(await room.isVerified(sid));
      if (needsCheck && !(await verifyTurnstile(f.get("cf-turnstile-response"), ip, env)))
        return json(403, { error: "bot" });
      const r = await room.vote({ sid, ip, code: f.get("code") || "", entry: f.get("entry") || "", verified: needsCheck });
      const headers = fresh ? { "set-cookie": `s=${sid}; Path=/stem; HttpOnly; Secure; SameSite=Lax; Max-Age=86400` } : {};
      if ((req.headers.get("accept") || "").includes("application/json")) return json(r.status, r.body, headers);
      return new Response(null, { status: 303, headers: { location: `/stem?${r.status === 200 ? "ok" : "feil"}=1`, ...headers } });
    }

    if (url.pathname === "/ws/stem" || url.pathname === "/ws/skjerm") {
      if (req.headers.get("upgrade") !== "websocket") return json(426, { error: "upgrade" });
      if (!sameOrigin(req)) return json(403, { error: "origin" });
      const screen = url.pathname === "/ws/skjerm";
      if (screen && req.headers.get("x-admin") !== env.ADMIN_TOKEN) return json(401, { error: "auth" });
      const fwd = new Request(req, { headers: new Headers(req.headers) });
      fwd.headers.set("x-role", screen ? "screen" : "voter");
      fwd.headers.set("x-ip", ip);
      return room.fetch(fwd);
    }

    if (url.pathname.startsWith("/admin/")) {
      if (req.method !== "POST") return json(405, { error: "method" });
      if (req.headers.get("x-admin") !== env.ADMIN_TOKEN) return json(401, { error: "auth" });
      const body = (await readLimited(req, 4096)) || "{}";
      return json(200, await room.admin(url.pathname.slice(7), JSON.parse(body)));
    }
    return json(404, { error: "not found" });
  },
};

export class VoteRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS votes (sid TEXT PRIMARY KEY, entry TEXT NOT NULL, at INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS verified (sid TEXT PRIMARY KEY)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    this.buckets = new Map(); // bare i minnet, ingen IP lagres
    this.stats = { accepted: 0, changed: 0, badCode: 0, limited: 0, closed: 0, badEntry: 0 };
    this.dirty = false;
    this.timer = null;
    this.load();
  }

  load() {
    const m = Object.fromEntries(this.sql.exec("SELECT k, v FROM meta").toArray().map((r) => [r.k, r.v]));
    this.phase = m.phase || "ready";
    this.code = m.code || "";
    this.entries = m.entries ? JSON.parse(m.entries) : [];
    this.tally = Object.fromEntries(this.entries.map((e) => [e, 0]));
    for (const r of this.sql.exec("SELECT entry, COUNT(*) AS n FROM votes GROUP BY entry")) this.tally[r.entry] = r.n;
  }

  setMeta(k, v) {
    this.sql.exec("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v);
  }

  hit(key, lim) {
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b || now - b.t > lim.ms) b = { t: now, n: 0 };
    b.n++;
    this.buckets.set(key, b);
    if (this.buckets.size > 50_000) this.buckets.clear(); // tak på minnebruken under angrep
    return b.n <= lim.n;
  }

  async isVerified(sid) {
    return this.sql.exec("SELECT 1 FROM verified WHERE sid = ?", sid).toArray().length > 0;
  }

  async vote({ sid, ip, code, entry, verified }) {
    if (!this.hit(`ip:${ip}`, LIMITS.requestsPerIp)) return this.rej("limited", 429);
    if (this.phase !== "open") return this.rej("closed", 409);
    if (code !== this.code) {
      this.stats.badCode++;
      if (!this.hit(`bad:${ip}`, LIMITS.badCodePerIp)) return this.rej("limited", 429);
      return { status: 403, body: { error: "code" } };
    }
    if (!this.hit(`s:${sid}`, LIMITS.votesPerSession)) return this.rej("limited", 429);
    if (!Object.hasOwn(this.tally, entry)) return this.rej("badEntry", 400);
    if (verified) this.sql.exec("INSERT OR IGNORE INTO verified (sid) VALUES (?)", sid);
    const prev = this.sql.exec("SELECT entry FROM votes WHERE sid = ?", sid).toArray()[0];
    if (prev) {
      if (prev.entry === entry) return { status: 200, body: { ok: true, entry } };
      this.tally[prev.entry]--;
      this.stats.changed++;
    } else this.stats.accepted++;
    this.sql.exec(
      "INSERT INTO votes (sid, entry, at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET entry = excluded.entry, at = excluded.at",
      sid, entry, Date.now(),
    );
    this.tally[entry]++;
    this.schedule();
    return { status: 200, body: { ok: true, entry } };
  }

  rej(kind, status) {
    this.stats[kind]++;
    return { status, body: { error: kind } };
  }

  schedule() {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.dirty) this.broadcast();
    }, BROADCAST_MS);
  }

  broadcast() {
    this.dirty = false;
    const voters = this.ctx.getWebSockets("voter").length;
    const msg = JSON.stringify({ phase: this.phase, tally: this.tally, voters });
    const small = JSON.stringify({ phase: this.phase, voters });
    for (const ws of this.ctx.getWebSockets("screen")) try { ws.send(msg); } catch {}
    for (const ws of this.ctx.getWebSockets("voter")) try { ws.send(small); } catch {}
  }

  async admin(action, body) {
    if (action === "setup") {
      this.sql.exec("DELETE FROM votes");
      this.sql.exec("DELETE FROM verified");
      this.setMeta("entries", JSON.stringify(body.entries));
      this.setMeta("code", String(body.code));
      this.setMeta("phase", "ready");
      this.buckets.clear();
      for (const k of Object.keys(this.stats)) this.stats[k] = 0;
      this.load();
    } else if (action === "open" || action === "close") {
      this.setMeta("phase", action === "open" ? "open" : "closed");
      this.phase = action === "open" ? "open" : "closed";
      this.broadcast();
    } else if (action === "reset-limits") this.buckets.clear();
    return {
      phase: this.phase, tally: this.tally, stats: this.stats,
      voters: this.ctx.getWebSockets("voter").length, screens: this.ctx.getWebSockets("screen").length,
      rows: this.sql.exec("SELECT COUNT(*) AS n FROM votes").one().n,
    };
  }

  async fetch(req) {
    const role = req.headers.get("x-role");
    const ip = req.headers.get("x-ip") || "0.0.0.0";
    if (role === "voter") {
      if (this.ctx.getWebSockets("voter").length >= MAX_VOTER_SOCKETS) return json(503, { error: "full" });
      // Telles med merkelappen på forbindelsen, så tallet overlever at objektet legges i dvale
      if (this.ctx.getWebSockets(`ip:${ip}`).length >= MAX_SOCKETS_PER_IP) return json(429, { error: "limited" });
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [role, `ip:${ip}`]);
    pair[1].serializeAttachment({ role, ip, msgs: 0, t: Date.now() });
    if (role === "screen") pair[1].send(JSON.stringify({ phase: this.phase, tally: this.tally }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // Klientene skal ikke sende noe annet enn «ping». Store eller hyppige meldinger lukker forbindelsen.
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment();
    const now = Date.now();
    if (now - a.t > 1000) { a.t = now; a.msgs = 0; }
    a.msgs++;
    ws.serializeAttachment(a);
    const size = typeof msg === "string" ? msg.length : msg.byteLength;
    if (size > 64 || a.msgs > 5) { ws.close(1008, "policy"); return; }
    if (msg === "ping") ws.send("pong");
  }

  async webSocketClose(ws, code) {
    try { ws.close(code, "bye"); } catch {}
  }
}
