// VoteRoom: Durable Object for kåringen (ett per år). Bygger på spiken (reference/spike/), som tålte 1800 tilkoblede
// mobiler og 400 mobiler bak samme IP. Objektet er enkelttrådet, så hver stemme telles nøyaktig.
//
//  - Stemming i salen: kode per kategori, Turnstile første gang en mobil stemmer, én stemme per mobil og kategori som kan
//    endres til avsløringen starter eller nedtellingen er ute, og grenser per økt og per IP. IP-adressene holdes bare i
//    minnet som SHA-256 (AGENTS.md).
//  - Kåringen: tilstanden fra src/show.js, med angre (40 steg), pause og QR-kode. Poengene regnes én gang når
//    avsløringen starter (src/scoring.js) og ligger fast etterpå.
//  - Storskjerm, kontroll og mobiler får oppdateringer over WebSocket, maks fire ganger i sekundet.
import { DurableObject } from "cloudflare:workers";
import { score } from "../scoring.js";
import { mergeSettings, SETTINGS_KEY, CATEGORIES, CATEGORY_IDS, reelsLength } from "../settings.js";
import { freshCategory, next, visible, juryColumns, pendingReason, podium, nextLabel, hallOpen, revealStarted, announcement, nowText, phaseText, categoryDone, followingCategory } from "../show.js";
import { sponsorList, juryList } from "../sponsors.js";
import { loadSettings, testPhaseAllowed } from "./settings-store.js";
import { periodClosed } from "./jury.js";
import { phaseInstant } from "../time.js";

const MAX_VOTER_SOCKETS = 2000;
const MAX_SOCKETS_PER_IP = 600; // hele salen deler ofte én IP bak wifi
const LIMITS = {
  badCodePerIp: { n: 20, ms: 60_000 },
  votesPerSession: { n: 6, ms: 10_000 },
  requestsPerIp: { n: 600, ms: 10_000 },
};
const BROADCAST_MS = 250;
const HISTORY = 40;

// Kategoriene som er med i kåringen (velges i Kåring). Tilstand fra før valget fantes, har alle med.
const included = (st) => (st.include?.length ? CATEGORY_IDS.filter((id) => st.include.includes(id)) : CATEGORY_IDS);

export class VoteRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS votes (cat TEXT NOT NULL, sid TEXT NOT NULL, entry TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (cat, sid))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS verified (sid TEXT PRIMARY KEY)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    this.buckets = new Map();
    this.timer = null;
    this.queue = Promise.resolve(); // kommandoene, én om gangen
    this.ready = null; // fremdriften for nedlasting på storskjermen, bare i minnet
  }

  // ---- Lagring ----

  get(k, fallback) {
    const row = this.sql.exec("SELECT v FROM meta WHERE k = ?", k).toArray()[0];
    return row ? JSON.parse(row.v) : fallback;
  }

  put(k, v) {
    this.sql.exec("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v));
  }

  state() {
    return this.get("state", {
      cat: "foto",
      pause: false,
      showJoin: false,
      last: null,
      cats: Object.fromEntries(CATEGORY_IDS.map((id) => [id, freshCategory([])])),
    });
  }

  async settings() {
    const value = await this.env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(SETTINGS_KEY).first("value");
    return mergeSettings(value ? JSON.parse(value) : null);
  }

  // Jurygruppene på takkeskjermen, med logoene fra innstillingene
  async juryGroups() {
    return (await this.env.DB.prepare("SELECT id, name FROM jury_groups ORDER BY created_at").all()).results;
  }

  opts(settings) {
    return { whyFirst: settings.whyFirst, juryReveal: settings.juryReveal, webWeight: Math.round(settings.wN / 10) * 10, webAll: !!settings.webAll, topN: settings.topN };
  }

  // ---- Grenser (bare i minnet) ----

  hit(key, lim) {
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b || now - b.t > lim.ms) b = { t: now, n: 0 };
    b.n++;
    this.buckets.set(key, b);
    if (this.buckets.size > 50_000) this.buckets.clear();
    return b.n <= lim.n;
  }

  // ---- Stemming i salen ----

  async isVerified(sid) {
    return this.sql.exec("SELECT 1 FROM verified WHERE sid = ?", sid).toArray().length > 0;
  }

  // Offentlig: kategorien som er åpen for stemming, med bidragene. Ingen poeng.
  async publicInfo() {
    const st = this.state();
    const c = st.cats[st.cat];
    const data = this.get(`data:${st.cat}`, null);
    return {
      cat: st.cat,
      open: hallOpen(c),
      closeAt: c.closeAt,
      entries: data && (c.phase === "open") ? data.entries.map((e) => ({ id: e.id, title: e.title, by: e.by })) : [],
    };
  }

  // Fasen i kåringen per kategori, til oversikten for arrangøren
  async phases() {
    const st = this.state();
    return Object.fromEntries(CATEGORY_IDS.map((id) => [id, st.cats[id].phase]));
  }

  // Stemmesiden i salen: fasen per kategori, og om koden mobilen har, er riktig. Koden sendes aldri til mobilen.
  async hallInfo(code, now = Date.now()) {
    const st = this.state();
    return {
      cat: st.cat,
      cats: Object.fromEntries(Object.entries(st.cats).map(([id, c]) => [id, {
        phase: c.phase,
        open: hallOpen(c, now),
        closeAt: c.closeAt ?? null,
        codeOk: !!st.hallCode && code === st.hallCode,
      }])),
    };
  }

  async vote({ sid, ipKey, code, entry, verified }) {
    if (!this.hit(`ip:${ipKey}`, LIMITS.requestsPerIp)) return { status: 429, error: "Mange stemmer fra samme nett. Prøv igjen om litt." };
    const st = this.state();
    // Stemmen gjelder kategorien bidraget hører til. Salen kan stemme i alle kategoriene som er åpne, som i prototypen,
    // ikke bare i den som er valgt i Kåring.
    const cat = Object.keys(st.cats).find((k) => st.cats[k].entries.includes(entry)) ?? null;
    const c = st.cats[cat ?? st.cat];
    if (!c || !hallOpen(c)) return { status: 409, error: "Stemmingen er stengt" };
    if (code !== st.hallCode) {
      if (!this.hit(`bad:${ipKey}`, LIMITS.badCodePerIp)) return { status: 429, error: "For mange feil koder. Vent et minutt." };
      return { status: 403, error: "Feil kode. Koden står på storskjermen." };
    }
    if (!this.hit(`s:${sid}`, LIMITS.votesPerSession)) return { status: 429, error: "Vent litt før du endrer stemmen igjen." };
    if (!cat) return { status: 400, error: "Ukjent bidrag" };
    if (verified) this.sql.exec("INSERT OR IGNORE INTO verified (sid) VALUES (?)", sid);
    this.sql.exec(
      "INSERT INTO votes (cat, sid, entry, at) VALUES (?, ?, ?, ?) ON CONFLICT(cat, sid) DO UPDATE SET entry = excluded.entry, at = excluded.at",
      cat, sid, entry, Date.now(),
    );
    this.schedule();
    return { status: 200, entry };
  }

  tally(cat) {
    const out = {};
    for (const r of this.sql.exec("SELECT entry, COUNT(*) AS n FROM votes WHERE cat = ? GROUP BY entry", cat)) out[r.entry] = r.n;
    return out;
  }

  // ---- Data fra D1 ----

  // Henter godkjente bidrag, jurygruppene, poengene, begrunnelsene og internettstemmene for en kategori
  async loadCategory(cat) {
    const db = this.env.DB;
    const { results: entries } = await db.prepare(
      `SELECT e.id, e.title, e.url, e.file_type, e.file_size, e.updated_at, u.name AS by FROM entries e JOIN users u ON u.id = e.user_id
       WHERE e.status = 'approved' AND e.category = ? ORDER BY e.created_at`,
    ).bind(cat).all();
    const { results: groups } = await db.prepare(`SELECT id, name, share_${cat} AS share, delivered_at FROM jury_groups ORDER BY created_at`).all();
    const { results: scoreRows } = await db.prepare(
      `SELECT s.* FROM jury_scores s JOIN entries e ON e.id = s.entry_id WHERE e.category = ? AND e.status = 'approved'`,
    ).bind(cat).all();
    const { results: webRows } = await db.prepare("SELECT entry_id, COUNT(*) AS n FROM web_votes WHERE category = ? GROUP BY entry_id").bind(cat).all();
    const scores = {};
    const reasons = {};
    for (const s of scoreRows) {
      (scores[s.entry_id] ??= {})[s.group_id] = { sc: [s.c1, s.c2, s.c3, s.c4], inh: s.inhabil === 1 };
      if (!s.inhabil && s.reason) (reasons[s.entry_id] ??= {})[s.group_id] = s.reason;
    }
    return {
      // v: versjonen av filen, så storskjermen henter den på nytt når den er byttet (adressen og cachen har v med)
      entries: entries.map((e) => ({ id: e.id, title: e.title, by: e.by, url: e.url, fileType: e.file_type, v: `${e.file_size ?? 0}-${Date.parse(e.updated_at) || 0}`, reasons: reasons[e.id] ?? {} })),
      groups: groups.map((g) => ({ id: g.id, name: g.name, share: g.share, delivered: !!g.delivered_at })),
      scores,
      web: Object.fromEntries(webRows.map((r) => [r.entry_id, r.n])),
    };
  }

  // Henter bidragene, jurypoengene og nettstemmene i kategorien fra D1 og starter presentasjonen på nytt. Fasen (åpen
  // stemming) og nedtellingen beholdes. Bare før avsløringen har startet.
  async prepareCategory(st, cat, actor) {
    const data = await this.loadCategory(cat);
    this.put(`data:${cat}`, data);
    const c = st.cats[cat];
    st.cats[cat] = { ...freshCategory(data.entries.map((e) => e.id)), phase: c.phase, closeAt: c.closeAt, prepared: true };
    await this.audit(actor, `Klargjorde ${catName(cat)} med ${data.entries.length} bidrag`, cat);
  }

  // ---- Kommandoer fra kontrollen og fjernkontrollen ----

  // Én kommando om gangen. En kommando venter på D1 underveis, så to samtidige (raske klikk, eller Kåring og
  // fjernkontrollen) ville ellers lest samme tilstand, og det ene steget ville blitt borte.
  command(action, args, actor) {
    const run = this.queue.then(() => this.run(action, args, actor));
    this.queue = run.catch(() => {});
    return run;
  }

  async run(action, args, actor) {
    const st = this.state();
    const settings = await this.settings();
    const opts = this.opts(settings);
    const cat = st.cat;
    let c = st.cats[cat];
    const log = (what) => this.audit(actor, what, cat);
    const remember = () => {
      const hist = this.get("hist", []);
      hist.push({ cat, c, last: st.last });
      this.put("hist", hist.slice(-HISTORY));
    };

    switch (action) {
      case "prepare": {
        // Klargjør alle kategoriene som ikke har startet avsløringen, så kåringen kan gå gjennom alle etter hverandre.
        // Henter bidragene på nytt. Ikke etter at avsløringen har startet, ellers kunne poengene endres.
        const todo = included(st).filter((id) => !revealStarted(st.cats[id]));
        if (!todo.length) return { error: "Avsløringen har startet i alle kategoriene i kåringen. De kan ikke lastes på nytt." };
        for (const id of todo) await this.prepareCategory(st, id, actor);
        break;
      }
      case "include": {
        // Hvilke kategorier som er med i kåringen: Neste går bare gjennom disse, og bare disse klargjøres
        const list = CATEGORY_IDS.filter((id) => Array.isArray(args.cats) && args.cats.includes(id));
        if (!list.length) return { error: "Minst én kategori må være med i kåringen" };
        st.include = list;
        await log(`Kategoriene i kåringen: ${list.map(catName).join(", ")}`);
        break;
      }
      case "category": {
        if (!CATEGORY_IDS.includes(args.cat)) return { error: "Ukjent kategori" };
        st.cat = args.cat;
        st.last = null;
        st.showThanks = false;
        break;
      }
      case "open": {
        if (revealStarted(c)) return { error: "Avsløringen har startet" };
        if (!this.get(`data:${cat}`, null)) return { error: "Klargjør kategorien først" };
        // Én kode for salen hele kvelden, som i prototypen. Den lages første gang stemmingen åpnes.
        st.hallCode = st.hallCode || newCode();
        c = { ...c, phase: "open", closeAt: null };
        st.cats[cat] = c;
        await log(`Åpnet stemmingen i ${catName(cat)}`);
        this.put("state", st);
        this.broadcast();
        return { ok: true, code: st.hallCode };
      }
      case "countdown": {
        const seconds = Number(args.seconds);
        if (c.phase !== "open" || !Number.isInteger(seconds) || seconds < 5 || seconds > 600) return { error: "Ugyldig nedtelling" };
        c = { ...c, closeAt: Date.now() + seconds * 1000 };
        st.cats[cat] = c;
        await this.ctx.storage.setAlarm(c.closeAt);
        await log(`Startet nedtelling på ${seconds} s i ${catName(cat)}`);
        break;
      }
      case "newcode": {
        st.hallCode = newCode();
        await log("Lagde ny kode for salen");
        break;
      }
      case "uncount": {
        if (c.phase !== "open" || !c.closeAt) return { error: "Ingen nedtelling" };
        c = { ...c, closeAt: null };
        st.cats[cat] = c;
        await this.ctx.storage.deleteAlarm();
        await log(`Avbrøt nedtellingen i ${catName(cat)}`);
        break;
      }
      case "prev": {
        // Forrige bidrag i presentasjonen, som prev() i prototypen. Etter at avsløringen har startet: angre.
        if (revealStarted(c)) return this.command("undo", args, actor);
        if (c.show >= 0) c = { ...c, show: c.show - 1 };
        else if (c.presented) c = { ...c, presented: false, show: c.entries.length - 1 };
        else return { error: "Ingenting å gå tilbake til" };
        st.cats[cat] = c;
        break;
      }
      case "repeat":
        if (revealStarted(c)) return { error: "Avsløringen har startet" };
        st.cats[cat] = { ...c, presented: false, show: -1 };
        break;
      case "skip":
        if (revealStarted(c)) return { error: "Avsløringen har startet" };
        st.cats[cat] = { ...c, presented: true, show: -1 };
        break;
      case "alljury": {
        // Hele juryen på én gang, som cAllJ i prototypen. Poengene er låst, bare visningen hopper fram.
        const result = this.get(`result:${cat}`, null);
        if (c.phase !== "jury" || !result) return { error: "Bare mens juryens poeng vises" };
        remember();
        const groups = result.activeGroups;
        if (opts.juryReveal === "group" && groups.length > 1) {
          const gid = groups[groups.length - 1];
          const list = result.order.groupReveal[gid];
          st.cats[cat] = { ...c, sub: 0, jg: groups.length - 1, jStep: list.length };
          st.last = { id: list[list.length - 1], kind: "j", gid };
        } else {
          st.cats[cat] = { ...c, sub: 0, jStep: c.entries.length };
          st.last = { id: result.order.juryReveal[c.entries.length - 1], kind: "j" };
        }
        await log(`Viste hele juryen i ${catName(cat)}`);
        break;
      }
      case "clearvotes": {
        // Nullstill stemmene fra salen i kategorien (og tallene for hånd), bare før avsløringen
        if (revealStarted(c)) return { error: "Avsløringen har startet" };
        this.sql.exec("DELETE FROM votes WHERE cat = ?", cat);
        this.ctx.storage.sql.exec("DELETE FROM meta WHERE k = ?", `manual:${cat}`);
        await log(`Nullstilte stemmene fra salen i ${catName(cat)}`);
        break;
      }
      case "manual": {
        // Stemmer for hånd: erstatter tallene fra salen og eventuelt internett for kategorien, før avsløringen
        if (revealStarted(c)) return { error: "Avsløringen har startet" };
        const counts = args.counts ?? {};
        const clean = {};
        for (const id of c.entries) {
          const h = Number(counts[id]?.hall);
          const w = counts[id]?.web === undefined || counts[id]?.web === "" ? null : Number(counts[id].web);
          if (!Number.isInteger(h) || h < 0 || h > 9999 || (w !== null && (!Number.isInteger(w) || w < 0 || w > 99999))) return { error: "Tallene må være hele tall" };
          clean[id] = { hall: h, web: w };
        }
        this.put(`manual:${cat}`, clean);
        await log(`La inn stemmer for hånd i ${catName(cat)}: ${JSON.stringify(clean)}`);
        break;
      }
      case "next": {
        // Takkeskjermen er det siste i kåringen. Er den vist midt i kåringen (T), tas den bort først, som pausen.
        if (st.showThanks) {
          if (categoryDone(c) && !followingCategory(included(st), st.cats, cat)) return { error: "Kåringen er ferdig" };
          st.showThanks = false;
          break;
        }
        // Pause, stor QR-kode og alle vinnere tas bort først, som next() i prototypen
        if (st.pause || st.showJoin || st.showAll) {
          st.pause = false;
          st.showJoin = false;
          st.showAll = false;
          break;
        }
        // Pallen er ferdig: videre til neste kategori, som klargjøres hvis det ikke er gjort
        if (categoryDone(c)) {
          let to = followingCategory(included(st), st.cats, cat);
          while (to && !st.cats[to].prepared && !revealStarted(st.cats[to])) {
            await this.prepareCategory(st, to, actor);
            if (st.cats[to].entries.length) break;
            to = followingCategory(included(st), st.cats, to);
          }
          if (!to) {
            // Vinneren i siste kategori er kåret: takk til juryen og sponsorene, hvis det er noen
            if (!sponsorList(settings).length && !(await this.juryGroups()).length) return { error: "Alle kategoriene i kåringen er kåret" };
            st.showThanks = true;
            await log("Viste takk til juryen og sponsorene");
            break;
          }
          st.cat = to;
          st.last = null;
          st.pause = false;
          st.showJoin = false;
          await this.audit(actor, `Gikk videre til ${catName(to)}`, to);
          break;
        }
        let r = next(c, this.get(`result:${cat}`, null), opts);
        if (r.needsResult) {
          await this.startReveal(cat, c, settings);
          r = next(c, this.get(`result:${cat}`, null), opts);
          await log(`Startet avsløringen i ${catName(cat)}. Salen er stengt, og poengene er låst.`);
        } else remember();
        st.cats[cat] = r.c;
        if (r.last) st.last = r.last;
        st.pause = false;
        st.showJoin = false;
        break;
      }
      case "undo": {
        if (st.showThanks) {
          st.showThanks = false;
          break;
        }
        if (st.pause || st.showJoin || st.showAll) {
          st.pause = false;
          st.showJoin = false;
          st.showAll = false;
          break;
        }
        // Angrer visningen, ikke poengene: poengene og stemmene er låst når avsløringen har startet
        const hist = this.get("hist", []);
        const i = hist.findLastIndex((h) => h.cat === cat);
        if (i < 0) return { error: "Ingenting å angre" };
        const [h] = hist.splice(i, 1);
        this.put("hist", hist);
        if (!revealStarted(h.c) && revealStarted(c)) return { error: "Starten på avsløringen kan ikke angres" };
        st.cats[cat] = h.c;
        st.last = h.last;
        await log(`Angret ett steg i ${catName(cat)}`);
        break;
      }
      case "pause":
        st.pause = !st.pause;
        break;
      case "join":
        // Stor QR-kode: lager koden for salen hvis den ikke finnes, som toggleJoin i prototypen
        st.showJoin = !st.showJoin;
        if (st.showJoin && !st.hallCode) {
          st.hallCode = newCode();
          await log("Lagde kode for salen");
        }
        break;
      case "all":
        st.showAll = !st.showAll;
        break;
      case "thanks":
        // Takk til juryen og sponsorene, også midt i kåringen
        if (!st.showThanks && !sponsorList(settings).length && !(await this.juryGroups()).length) return { error: "Ingen jury eller sponsorer å takke" };
        st.showThanks = !st.showThanks;
        if (st.showThanks) await log("Viste takk til juryen og sponsorene");
        break;
      case "refresh":
        // Innstillingene er endret: send visningen på nytt
        break;
      default:
        return { error: "Ukjent kommando" };
    }
    this.put("state", st);
    this.broadcast();
    return { ok: true };
  }

  // Når avsløringen starter: salen stenges, og poengene regnes én gang med jury, internett og salen
  async startReveal(cat, c, settings) {
    const data = this.get(`data:${cat}`, null) ?? (await this.loadCategory(cat));
    const manual = this.get(`manual:${cat}`, null);
    const hall = manual ? Object.fromEntries(Object.entries(manual).map(([id, m]) => [id, m.hall])) : this.tally(cat);
    const web = manual && Object.values(manual).some((m) => m.web !== null)
      ? Object.fromEntries(Object.entries(manual).map(([id, m]) => [id, m.web ?? data.web[id] ?? 0]))
      : data.web;
    const result = score({
      entries: data.entries.map((e) => ({ id: e.id })),
      groups: data.groups,
      scores: data.scores,
      hall,
      web,
      settings,
    });
    this.put(`result:${cat}`, result);
    const stmts = data.entries.map((e) => this.env.DB.prepare(
      `INSERT INTO hall_tallies (category, entry_id, votes, web_votes, manual) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (category, entry_id) DO UPDATE SET votes = excluded.votes, web_votes = excluded.web_votes, manual = excluded.manual,
         saved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    ).bind(cat, e.id, hall[e.id] ?? 0, web[e.id] ?? 0, manual ? 1 : 0));
    if (stmts.length) await this.env.DB.batch(stmts);
  }

  async audit(actor, action, subject) {
    await this.env.DB.prepare("INSERT INTO audit_log (actor, action, subject) VALUES (?, ?, ?)").bind(String(actor).slice(0, 200), action, subject).run();
  }

  // Resultatene per kategori, til publiseringen: bare kategorier der avsløringen har startet
  async allResults() {
    const st = this.state();
    const out = {};
    for (const id of CATEGORY_IDS) {
      const result = this.get(`result:${id}`, null);
      if (!result) continue;
      out[id] = { phase: st.cats[id].phase, result, data: this.get(`data:${id}`, null) };
    }
    return out;
  }

  // Nullstilling til neste år: alt i objektet slettes
  async reset() {
    this.sql.exec("DELETE FROM votes");
    this.sql.exec("DELETE FROM verified");
    this.sql.exec("DELETE FROM meta");
    this.buckets.clear();
    this.ready = null;
    this.broadcast();
    return { ok: true };
  }

  async setReady(info) {
    this.ready = { done: Number(info.done) || 0, total: Number(info.total) || 0, failed: Number(info.failed) || 0, at: Date.now() };
    this.broadcast();
    return { ok: true };
  }

  async alarm() {
    this.broadcast();
  }

  // Fasiten og nettstemmene per bidrag, bare til Kåring. En administrator kan delta selv, så de holdes tilbake til
  // juryen og internettstemmingen er stengt (webTo) eller avsløringen har startet. Testfasen gjelder som ellers.
  async secretsOpen(settings, locked) {
    if (locked) return true;
    const testPhase = testPhaseAllowed(this.env) ? (await loadSettings(this.env)).testPhase : "";
    const t = phaseInstant(settings, testPhase);
    return periodClosed(settings, Number.isFinite(t) ? t : Date.now());
  }

  // Meldingen til en klient. Storskjermen får aldri fasiten eller tallene per bidrag.
  message(view, role) {
    const { fasit, manualRows, ...open } = view;
    return JSON.stringify({ type: "view", view: role === "control" ? view : open });
  }

  // ---- Visningen ----

  async view() {
    const st = this.state();
    const settings = await this.settings();
    const opts = this.opts(settings);
    const c = st.cats[st.cat];
    const juryGroups = await this.juryGroups();
    const thanks = sponsorList(settings).length + juryGroups.length > 0;
    const data = this.get(`data:${st.cat}`, { entries: [], groups: [] });
    const result = this.get(`result:${st.cat}`, null);
    const byId = Object.fromEntries(data.entries.map((e) => [e.id, e]));
    const groupName = (gid) => data.groups.find((g) => g.id === gid)?.name ?? "";
    const reason = pendingReason(c, result, opts);
    const reasonText = reason
      ? (reason.gid ? [{ group: groupName(reason.gid), text: byId[reason.id]?.reasons[reason.gid] ?? "" }]
        : Object.entries(byId[reason.id]?.reasons ?? {}).map(([gid, text]) => ({ group: groupName(gid), text })))
      : null;
    // Stemmene som teller: for hånd hvis de er lagt inn, ellers fra mobilene og internett
    const manualMap = this.get(`manual:${st.cat}`, null);
    const hallCounts = manualMap ? Object.fromEntries(Object.entries(manualMap).map(([id, m]) => [id, m.hall])) : this.tally(st.cat);
    const hallVotes = Object.values(hallCounts).reduce((a, b) => a + b, 0);
    const now = Date.now();
    const names = Object.fromEntries(data.groups.map((g) => [g.id, g.name]));
    const titles = Object.fromEntries(data.entries.map((e) => [e.id, e.title]));
    const web = { ...(data.web ?? {}), ...Object.fromEntries(Object.entries(this.get(`manual:${st.cat}`, {}) ?? {}).filter(([, v]) => v.web != null).map(([id, v]) => [id, v.web])) };
    const ann = announcement(c, result, opts, { last: st.last, names, titles, reasons: Object.fromEntries(data.entries.map((e) => [e.id, e.reasons])), webVotes: web, catName: catName(st.cat), mode: settings.mode });
    const hist = this.get("hist", []);
    const locked = revealStarted(c);
    // Fasiten for konferansieren: resultatet når avsløringen har startet, ellers regnet med stemmene så langt
    const open = await this.secretsOpen(settings, locked);
    const preview = !open ? null : result ?? (data.entries.length ? score({ entries: data.entries.map((e) => ({ id: e.id })), groups: data.groups, scores: data.scores ?? {}, hall: hallCounts, web, settings }) : null);
    const missing = data.groups.filter((g) => g.share > 0).reduce((n, g) => n + data.entries.filter((e) => {
      const x = data.scores?.[e.id]?.[g.id];
      return !x || (!x.inh && x.sc.some((v) => v == null));
    }).length, 0);
    // Storskjermen: undertittel per kategori som i prototypen, overskriften over begrunnelsen, og pallen med poeng
    const SUB = { foto: `Tema: «${settings.photoTheme}»`, film: "YouTube · 1–3 minutter", reels: `Instagram · ${reelsLength(settings)}` };
    const totals = Object.fromEntries((result?.rows ?? []).map((r) => [r.id, r.total]));
    let reasonKick = "";
    if (reason) {
      const len = reason.gid ? result.order.groupReveal[reason.gid].length : c.entries.length;
      reasonKick = reason.gid ? `${groupName(reason.gid)} · ${c.jStep + 1} av ${len}` : `Juryens vurdering · ${c.jStep + 1} av ${len}`;
    }
    // Alle vinnere: de tre beste i hver kategori som er ferdig kåret
    const winners = CATEGORIES.filter((k) => included(st).includes(k.id) || st.cats[k.id].phase === "done").map((k) => {
      const kc = st.cats[k.id];
      const kr = this.get(`result:${k.id}`, null);
      const kd = this.get(`data:${k.id}`, { entries: [] });
      const byK = Object.fromEntries(kd.entries.map((e) => [e.id, e]));
      return { id: k.id, name: k.name, done: kc.phase === "done", top: kc.phase === "done" && kr ? kr.rows.slice(0, 3).map((r) => ({ id: r.id, title: byK[r.id]?.title ?? "", by: byK[r.id]?.by ?? "", total: r.total, fileType: byK[r.id]?.fileType ?? "" })) : [] };
    });
    return {
      year: settings.year,
      sub: SUB[st.cat],
      weightsText: { j: settings.wJ / 10, p: Math.max(0, 100 - settings.wJ - settings.wN) / 10, w: settings.wN / 10 },
      entries: data.entries.map((e) => ({ id: e.id, title: e.title, by: e.by, fileType: e.fileType, url: e.url })),
      reasonKick,
      pod: c.pod ?? 0,
      prizes: settings.prizes[st.cat] ?? [],
      winners,
      juries: data.groups.map((g) => g.name),
      allPrizes: settings.prizes,
      hallCode: st.hallCode ?? "",
      settings: { mode: settings.mode, wJ: settings.wJ, wN: settings.wN, whyFirst: settings.whyFirst, webAll: !!settings.webAll, topN: settings.topN, prizes: settings.prizes[st.cat] ?? ["", "", ""] },
      groups: data.groups.map((g) => ({ name: g.name, share: g.share, delivered: g.delivered })),
      missing,
      fasit: preview ? preview.rows.map((r) => ({ title: titles[r.id] ?? "", jurySum: r.jurySum, jury: r.jury, votesWeb: r.votesWeb, web: r.web, votesHall: r.votesHall, hall: r.hall, total: r.total })) : [],
      manualRows: data.entries.map((e) => ({ id: e.id, title: e.title, hall: hallCounts[e.id] ?? 0, web: open ? web[e.id] ?? 0 : manualMap?.[e.id]?.web ?? null })),
      fasitOpen: open,
      shown: { jury: c.phase === "jury" ? c.jStep : ["web", "pub", "done"].includes(c.phase) ? c.entries.length : 0, web: c.wStep ?? 0, hall: c.phase === "pub" ? c.pStep : c.phase === "done" ? c.entries.length : 0 },
      showAll: !!st.showAll,
      ann,
      now: now,
      nowText: nowText(st, c, { catName: catName(st.cat), titles }, ann, now),
      phaseText: phaseText(c.phase),
      // Før fasiten er åpen: bare de ekte nettstemmene, ellers kunne tall for hånd brukt til å regne ut stemmene per bidrag
      webVotes: Object.values(open ? web : data.web ?? {}).reduce((a, b) => a + b, 0),
      canUndo: hist.some((h) => h.cat === st.cat) || (!locked && (c.show >= 0 || c.presented)),
      locked,
      presented: !!c.presented,
      cat: st.cat,
      catName: catName(st.cat),
      phase: c.phase,
      pause: st.pause,
      showJoin: st.showJoin,
      showThanks: !!st.showThanks,
      // Logoene vises bare på storskjermen, i «Takk til juryen og sponsorene»
      sponsors: sponsorList(settings).map((s) => ({ name: s.name, logo: s.logo ? `/skjerm/sponsor/${s.logo}` : "", white: s.white })),
      thanksJury: juryList(juryGroups, settings).map((s) => ({ ...s, logo: s.logo ? `/skjerm/sponsor/${s.logo}` : "" })),
      closeAt: c.closeAt,
      voters: this.ctx.getWebSockets("voter").length,
      hallVotes,
      present: c.show >= 0 ? byId[c.entries[c.show]] ?? null : null,
      presentIndex: c.show,
      count: c.entries.length,
      group: c.phase === "jury" && result && opts.juryReveal === "group" && result.activeGroups.length > 1 ? groupName(result.activeGroups[c.jg]) : null,
      rows: visible(c, result, opts).map((r) => ({ ...r, title: byId[r.id]?.title ?? "", by: byId[r.id]?.by ?? "" })),
      // Én kolonne per jurygruppe på tavla når de gir poeng gruppe for gruppe, med gruppen som gir poeng nå markert
      juryCols: juryColumns(opts, result)?.map((gid, i) => ({ id: gid, name: groupName(gid), on: c.phase === "jury" && i === c.jg })) ?? null,
      last: st.last,
      reason: reason ? { id: reason.id, fileType: byId[reason.id]?.fileType ?? "", url: byId[reason.id]?.url ?? "", title: byId[reason.id]?.title ?? "", by: byId[reason.id]?.by ?? "", texts: reasonText } : null,
      podium: podium(c, result).map((p) => ({ ...p, title: byId[p.id]?.title ?? "", by: byId[p.id]?.by ?? "", total: totals[p.id] ?? 0, fileType: byId[p.id]?.fileType ?? "" })),
      label: categoryDone(c) && followingCategory(included(st), st.cats, st.cat)
        ? `Videre til neste kategori: ${catName(followingCategory(included(st), st.cats, st.cat))}`
        : categoryDone(c) && thanks && !st.showThanks ? "Takk til juryen og sponsorene"
        : !c.entries.length && !st.cats[st.cat].prepared ? "Klargjør kategorien først"
        : nextLabel(c, result, opts, Object.fromEntries(data.groups.map((g) => [g.id, g.name]))),
      prepared: c.entries.length > 0,
      manual: !!this.get(`manual:${st.cat}`, null),
      ready: this.ready,
      voteUrl: this.env.VOTE_URL || "",
      categories: CATEGORIES.map((k) => ({ id: k.id, name: k.name, phase: st.cats[k.id].phase, count: st.cats[k.id].entries.length, prepared: !!st.cats[k.id].prepared, included: included(st).includes(k.id) })),
      // Storskjermen laster ned filene i alle klargjorte kategorier, den som vises først, så hele kvelden tåler at nettet faller ut
      files: [st.cat, ...included(st).filter((id) => id !== st.cat)].flatMap((id) => (id === st.cat ? data : this.get(`data:${id}`, { entries: [] })).entries.map((e) => ({ id: e.id, fileType: e.fileType, v: e.v ?? "" }))),
    };
  }

  schedule() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.broadcast();
    }, BROADCAST_MS);
  }

  async broadcast() {
    const view = await this.view();
    const small = JSON.stringify({ type: "voter", cat: view.cat, open: view.phase === "open" && (!view.closeAt || Date.now() < view.closeAt), closeAt: view.closeAt });
    for (const role of ["screen", "control"]) {
      const text = this.message(view, role);
      for (const ws of this.ctx.getWebSockets(role)) try { ws.send(text); } catch {}
    }
    for (const ws of this.ctx.getWebSockets("voter")) try { ws.send(small); } catch {}
  }

  // ---- WebSocket ----

  async fetch(request) {
    const role = request.headers.get("x-role");
    const ipKey = request.headers.get("x-ip-key") || "";
    if (role === "voter") {
      if (this.ctx.getWebSockets("voter").length >= MAX_VOTER_SOCKETS) return new Response("full", { status: 503 });
      if (this.ctx.getWebSockets(`ip:${ipKey}`).length >= MAX_SOCKETS_PER_IP) return new Response("limited", { status: 429 });
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [["screen", "control"].includes(role) ? role : "voter", `ip:${ipKey}`]);
    pair[1].serializeAttachment({ msgs: 0, t: Date.now() });
    if (role === "screen" || role === "control") pair[1].send(this.message(await this.view(), role));
    else this.schedule();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // Klientene sender bare «ping». Store eller hyppige meldinger lukker forbindelsen.
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment() ?? { msgs: 0, t: Date.now() };
    const now = Date.now();
    if (now - a.t > 1000) {
      a.t = now;
      a.msgs = 0;
    }
    a.msgs++;
    ws.serializeAttachment(a);
    const size = typeof msg === "string" ? msg.length : msg.byteLength;
    if (size > 64 || a.msgs > 5) {
      ws.close(1008, "policy");
      return;
    }
    if (msg === "ping") ws.send("pong");
  }

  async webSocketClose(ws, code) {
    try {
      ws.close(code, "bye");
    } catch {}
    this.schedule();
  }
}

const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
// Sekssifret kode uten skjevhet: tall over det største multiplumet av 900 000 forkastes
const newCode = () => {
  const limit = Math.floor(2 ** 32 / 900_000) * 900_000;
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint32Array(1));
    if (n < limit) return String(100_000 + (n % 900_000));
  }
};
