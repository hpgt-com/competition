// Eksempeldataene fra prototypen som rader i databasen og filer i R2. Samme ID-er hver gang (avledet av innholdet), så
// skjermbilder og lenker er stabile. Brukes av scripts/seed-sample.mjs og test/visual/.
import { createHash } from "node:crypto";
import { loadPrototype } from "./prototype.mjs";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../../src/settings.js";

const uuid = (text) => {
  const h = createHash("sha256").update(`hpgt-sample:${text}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const slug = (s) => s.toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a").replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
// Tidspunktene i prototypen er norsk tid uten sone. I november er det UTC+1.
const utc = (local) => new Date(`${local}+01:00`).toISOString();

// jury_groups før jury_scores: triggerne låser poengene til grupper som har levert, men slipper dem gjennom når gruppen
// er borte. Fremmednøklene sjekkes først til slutt (defer_foreign_keys).
const TABLES = ["web_votes", "hall_tallies", "jury_groups", "jury_scores", "entry_parts", "entries", "sessions", "login_tokens", "oauth_states", "users", "audit_log", "settings"];

export function sampleData() {
  const p = loadPrototype();
  const s = p.sampleState("anon");
  const lines = ["PRAGMA defer_foreign_keys = ON;", ...TABLES.map((t) => `DELETE FROM ${t};`)];
  const files = [];
  const ids = {}; // prototypens ID → appens ID
  const users = new Map(); // navn → ID

  const user = (name, email) => {
    if (users.has(email)) return users.get(email);
    const id = uuid(`user:${email}`);
    users.set(email, id);
    lines.push(`INSERT INTO users (id, email, name, created_at) VALUES (${q(id)}, ${q(email)}, ${q(name)}, '2027-09-01T10:00:00.000Z');`);
    return id;
  };

  // Innstillingene: standardverdiene (samme som CFG0 i prototypen) med vekter, formel og premier fra sampleState
  const settings = { ...DEFAULT_SETTINGS, mode: s.mode, wJ: s.wJ, wN: s.wN, juryReveal: s.jReveal, whyFirst: s.whyFirst, topN: s.topN ?? 5, prizes: s.prizes };
  lines.push(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES (${q(SETTINGS_KEY)}, ${q(JSON.stringify(settings))}, '2027-09-01T10:00:00.000Z', 'eksempeldata');`);

  // Bidragene, med plassholderbildet fra prototypen som fil (foto 16:10, reels 9:16 som i prototypen)
  let minute = 0;
  for (const [cat, c] of Object.entries(s.cats)) {
    const kind = p.CATS.find((k) => k.id === cat).kind;
    for (const e of c.entries) {
      const id = uuid(`entry:${e.id}`);
      ids[e.id] = id;
      const uid = user(e.by, `${slug(e.by)}@eksempel.invalid`);
      // Med width og height får bildet egen størrelse og oppfører seg som et ekte bilde: helt bilde (contain) i
      // presentasjonen, beskåret (cover) i rutene. Uten dem fyller SVG-en boksen (slice) og ser innzoomet ut.
      const [w, h] = kind === "reels" ? [180, 320] : [320, 200];
      const svg = `<?xml version="1.0" encoding="UTF-8"?>\n${p.art(e.seed, kind).replace("<svg ", `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `)}`;
      const key = `sample/${cat}/${id}.svg`;
      files.push({ key, type: "image/svg+xml", body: svg });
      const at = new Date(Date.UTC(2027, 8, 1, 12, minute++)).toISOString();
      lines.push(
        `INSERT INTO entries (id, user_id, category, title, url, status, file_key, file_name, file_type, file_size, width, height, part_size, consent_at, created_at, updated_at, decided_by, decided_at) VALUES (` +
          [id, uid, cat, e.title, e.url || "", "approved", key, `${slug(e.title)}.svg`, "image/svg+xml", Buffer.byteLength(svg), w, h, 5242880, at, at, at, "eksempeldata", at].map(q).join(", ") +
          ");",
      );
    }
  }

  // Jurygruppene: poeng og begrunnelser først, så leveringen (etter levering kan poengene ikke endres)
  for (const g of s.jury.groups) {
    const gid = uuid(`group:${g.id}`);
    ids[g.id] = gid;
    const share = typeof g.share === "object" ? g.share : { foto: g.share, film: g.share, reels: g.share };
    lines.push(
      `INSERT INTO jury_groups (id, name, email, members, share_foto, share_film, share_reels, created_at) VALUES (` +
        [gid, g.name, g.email, JSON.stringify(g.members), share.foto, share.film, share.reels, g.id === "g1" ? "2027-09-01T10:00:00.000Z" : "2027-09-01T10:01:00.000Z"].map(q).join(", ") +
        ");",
    );
    for (const c of Object.values(s.cats)) {
      for (const e of c.entries) {
        const x = e.g[g.id];
        if (!x) continue;
        lines.push(
          `INSERT INTO jury_scores (group_id, entry_id, c1, c2, c3, c4, reason, inhabil, updated_at, updated_by) VALUES (` +
            [gid, ids[e.id], ...x.sc, x.why || "", x.inh ? 1 : 0, utc(g.delivered.at), g.delivered.by].map(q).join(", ") +
            ");",
        );
      }
    }
    lines.push(`UPDATE jury_groups SET delivered_at = ${q(utc(g.delivered.at))}, delivered_by = ${q(g.delivered.by)} WHERE id = ${q(gid)};`);
  }

  // Stemmene på internett: én velger per stemme, og hver velger stemmer én gang per kategori
  let voters = 0;
  for (const [cat, c] of Object.entries(s.cats)) {
    let v = 0;
    for (const e of c.entries) {
      for (let k = 0; k < (c.web[e.id] || 0); k++) {
        v++;
        const uid = v <= voters ? uuid(`user:velger-${v}@eksempel.invalid`) : user(`Velger ${v}`, `velger-${v}@eksempel.invalid`);
        lines.push(`INSERT INTO web_votes (user_id, category, entry_id, updated_at) VALUES (${q(uid)}, ${q(cat)}, ${q(ids[e.id])}, '2027-11-01T12:00:00.000Z');`);
      }
    }
    voters = Math.max(voters, v);
  }

  // Loggen fra prototypen, eldst først
  for (const l of [...s.log].reverse()) lines.push(`INSERT INTO audit_log (at, actor, action) VALUES (${q(utc(l.at))}, ${q(l.who)}, ${q(l.what)});`);

  // Stemmene fra salen per kategori, til «stemmer for hånd» (Durable Object-et)
  const hall = {};
  const hallByTitle = {};
  for (const [cat, c] of Object.entries(s.cats)) {
    hall[cat] = Object.fromEntries(c.entries.map((e) => [ids[e.id], { hall: c.votes[e.id] || 0, web: c.web[e.id] || 0 }]));
    hallByTitle[cat] = c.entries.map((e) => [e.title, c.votes[e.id] || 0]);
  }

  const entries = Object.values(s.cats).reduce((n, c) => n + c.entries.length, 0);
  return {
    sql: `${lines.join("\n")}\n`,
    files,
    ids,
    hall,
    hallByTitle,
    state: s,
    summary: `${entries} bidrag, ${s.jury.groups.length} jurygrupper, ${voters} velgere på internett`,
  };
}
