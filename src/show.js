// Kåringen som tilstandsmaskin: presentasjon av bidragene, avsløring gruppe for gruppe, så internett og salen én og én
// fra lavest til høyest, og podiet. Samme rekkefølge og regler som next() i reference/prototype.html. Ren logikk uten
// avhengigheter: VoteRoom (src/worker/room.js) lagrer tilstanden og sender visningen til storskjermen.
//
// Fasene per kategori: ready (ikke åpnet), open (salen kan stemme), jury, web, pub (salen), done (podiet).
// Poengene (result) regnes av src/scoring.js når avsløringen starter, og ligger fast etterpå.

export const PHASES = ["ready", "open", "jury", "web", "pub", "done"];

export function freshCategory(entryIds) {
  return { phase: "ready", entries: entryIds, show: -1, presented: false, jg: 0, jStep: 0, sub: 0, wStep: 0, pStep: 0, pod: 0, closeAt: null };
}

// Salen kan stemme til avsløringen starter eller nedtellingen er ute
export const hallOpen = (c, now = Date.now()) => c.phase === "open" && (!c.closeAt || now < c.closeAt);
export const revealStarted = (c) => !["ready", "open"].includes(c.phase);

const groupMode = (opts, result) => opts.juryReveal === "group" && result.activeGroups.length > 1;

// Topp N (topN, standard 5, 0 = av): i hver runde får alle utenfor topp N poengene samlet i ett steg først, som i
// Eurovision, og så kommer topp N én og én. Gir hvor mange som får poengene samlet i en runde med len bidrag.
export const topOf = (opts) => opts.topN ?? 5;
const bulk = (opts, len) => (topOf(opts) > 0 && len > topOf(opts) ? len - topOf(opts) : 0);

// Neste steg. state: { cat, last, pause, showJoin }, c: tilstanden for kategorien, result: fra score() når avsløringen
// har startet (ellers null), opts: { whyFirst, juryReveal, webWeight, webAll, topN }. Gir { c, last, needsResult } der needsResult
// betyr at avsløringen skal starte, og at poengene må regnes før neste steg.
export function next(c, result, opts) {
  c = { ...c };
  const n = c.entries.length;
  let last = null;
  if (!n) return { c, last };
  if (c.phase === "ready" || c.phase === "open") {
    if (!c.presented) {
      if (c.show < n - 1) c.show++;
      else {
        c.show = -1;
        c.presented = true;
      }
      return { c, last };
    }
    if (!result) return { c, last, needsResult: true };
    Object.assign(c, { phase: "jury", jStep: 0, jg: 0, sub: 0, show: -1, closeAt: null });
    return { c, last };
  }
  if (c.phase === "jury") {
    const afterJury = () => {
      c.phase = opts.webWeight > 0 ? "web" : "pub";
      c.wStep = 0;
      c.pStep = 0;
    };
    if (groupMode(opts, result)) {
      const gid = result.activeGroups[c.jg];
      const list = result.order.groupReveal[gid];
      if (c.jStep === 0 && bulk(opts, list.length)) {
        c.sub = 0;
        c.jStep = bulk(opts, list.length);
        last = { ids: list.slice(0, c.jStep), kind: "j", gid, top: topOf(opts) };
      } else if (c.jStep < list.length) {
        if (opts.whyFirst && c.sub === 0) c.sub = 1;
        else {
          c.sub = 0;
          last = { id: list[c.jStep], kind: "j", gid };
          c.jStep++;
        }
      } else if (c.jg < result.activeGroups.length - 1) {
        c.jg++;
        c.jStep = 0;
        c.sub = 0;
        last = { kind: "jg", gid: result.activeGroups[c.jg] };
      } else afterJury();
    } else if (c.jStep === 0 && bulk(opts, n)) {
      c.sub = 0;
      c.jStep = bulk(opts, n);
      last = { ids: result.order.juryReveal.slice(0, c.jStep), kind: "j", top: topOf(opts) };
    } else if (c.jStep < n) {
      if (opts.whyFirst && c.sub === 0) c.sub = 1;
      else {
        c.sub = 0;
        last = { id: result.order.juryReveal[c.jStep], kind: "j" };
        c.jStep++;
      }
    } else afterJury();
    return { c, last };
  }
  if (c.phase === "web") {
    // Alle poengene fra internett i én runde (avkrysning i Kåring), som webAll i prototypen
    if (opts.webAll) {
      if (c.wStep === 0) {
        const pts = Object.fromEntries(result.rows.map((r) => [r.id, r.web]));
        c.wStep = 1;
        last = { id: [...c.entries].sort((a, b) => pts[b] - pts[a])[0], kind: "w" };
      } else {
        c.phase = "pub";
        c.pStep = 0;
      }
      return { c, last };
    }
    if (c.wStep === 0 && bulk(opts, n)) {
      c.wStep = bulk(opts, n);
      last = { ids: result.order.webReveal.slice(0, c.wStep), kind: "w", top: topOf(opts) };
    } else if (c.wStep < n) {
      last = { id: result.order.webReveal[c.wStep], kind: "w" };
      c.wStep++;
    } else {
      c.phase = "pub";
      c.pStep = 0;
    }
    return { c, last };
  }
  if (c.phase === "pub") {
    if (c.pStep === 0 && bulk(opts, n)) {
      c.pStep = bulk(opts, n);
      last = { ids: result.order.hallReveal.slice(0, c.pStep), kind: "p", top: topOf(opts) };
    } else if (c.pStep < n) {
      last = { id: result.order.hallReveal[c.pStep], kind: "p" };
      c.pStep++;
    } else {
      c.phase = "done";
      c.pod = 0;
    }
    return { c, last };
  }
  if (c.phase === "done" && c.pod < Math.min(3, n)) c.pod++;
  return { c, last };
}

// Juryenes kolonner på tavla når de gir poeng gruppe for gruppe: gruppe-ID-ene i rekkefølgen de gir poeng. null når
// juryen vises samlet, eller det bare er én gruppe (én Jury-kolonne, som i prototypen).
// Flere enn tre grupper får ikke plass ved siden av hverandre, og vises da samlet.
export const MAX_JURY_COLUMNS = 3;
export const juryColumns = (opts, result) => (result && groupMode(opts, result) && result.activeGroups.length <= MAX_JURY_COLUMNS ? [...result.activeGroups] : null);

// Hva som er synlig nå: poeng per bidrag fra juryen, internett og salen, og summen. Bare det som er avslørt.
// juryBy: poengene fra hver jurygruppe for seg (gruppe-ID → poeng) når juryColumns ikke er null, ellers null.
export function visible(c, result, opts) {
  const ids = c.entries;
  const jury = {};
  const by = {};
  const cols = juryColumns(opts, result);
  const web = {};
  const hall = {};
  if (result) {
    const r = Object.fromEntries(result.rows.map((row) => [row.id, row]));
    const after = ["web", "pub", "done"].includes(c.phase);
    if (c.phase === "jury") {
      if (groupMode(opts, result)) {
        result.activeGroups.forEach((gid, gi) => {
          const list = result.order.groupReveal[gid];
          const shown = gi < c.jg ? list : gi === c.jg ? list.slice(0, c.jStep) : [];
          for (const id of shown) {
            jury[id] = (jury[id] ?? 0) + result.groupPoints[gid][id];
            (by[id] ??= {})[gid] = result.groupPoints[gid][id];
          }
        });
      } else for (const id of result.order.juryReveal.slice(0, c.jStep)) jury[id] = r[id].jury;
    } else if (after) {
      for (const id of ids) jury[id] = r[id].jury;
      if (cols) for (const gid of cols) for (const id of ids) (by[id] ??= {})[gid] = result.groupPoints[gid][id];
    }
    const webShown = c.phase === "web" ? (opts.webAll && c.wStep >= 1 ? ids : result.order.webReveal.slice(0, c.wStep)) : ["pub", "done"].includes(c.phase) ? ids : [];
    for (const id of webShown) web[id] = r[id].web;
    const hallShown = c.phase === "pub" ? result.order.hallReveal.slice(0, c.pStep) : c.phase === "done" ? ids : [];
    for (const id of hallShown) hall[id] = r[id].hall;
  }
  const rank = new Map((result?.order.juryRank ?? ids).map((id, i) => [id, i]));
  const rows = ids.map((id, idx) => ({
    id,
    jury: jury[id] ?? null,
    juryBy: cols ? Object.fromEntries(cols.map((gid) => [gid, by[id]?.[gid] ?? null])) : null,
    web: web[id] ?? null,
    hall: hall[id] ?? null,
    total: (jury[id] ?? 0) + (web[id] ?? 0) + (hall[id] ?? 0),
    idx,
  }));
  rows.sort((a, b) => b.total - a.total || (rank.get(a.id) ?? a.idx) - (rank.get(b.id) ?? b.idx));
  return rows;
}

// Begrunnelsen som vises før poengene (whyFirst): for neste bidrag som avsløres
export function pendingReason(c, result, opts) {
  if (c.phase !== "jury" || c.sub !== 1 || !result) return null;
  if (groupMode(opts, result)) {
    const gid = result.activeGroups[c.jg];
    return { id: result.order.groupReveal[gid][c.jStep], gid };
  }
  return { id: result.order.juryReveal[c.jStep], gid: null };
}

// Podiet: de tre beste i sluttresultatet, avslørt fra tredje til første plass
export function podium(c, result) {
  if (c.phase !== "done" || !result) return [];
  const top = result.rows.slice(0, Math.min(3, result.rows.length));
  return top.map((row, place) => ({ id: row.id, place: place + 1, shown: place >= top.length - c.pod }));
}

// Kategorien er ferdig kåret: hele pallen er vist
export const categoryDone = (c) => c.phase === "done" && c.entries.length > 0 && (c.pod ?? 0) >= Math.min(3, c.entries.length);

// Kategorien kåringen går videre til når pallen er ferdig, så alle kategoriene kan kjøres etter hverandre: den neste i
// rekkefølgen (og så fra starten) som ikke er ferdig kåret. En kategori som er klargjort uten bidrag, hoppes over. En som
// ikke er klargjort ennå, tas med og klargjøres når kåringen går dit. Gir null når alle er ferdige.
export function followingCategory(order, cats, current) {
  const i = order.indexOf(current);
  for (const id of [...order.slice(i + 1), ...order.slice(0, Math.max(0, i))]) {
    const k = cats[id];
    if (!k || categoryDone(k)) continue;
    if (k.prepared && !k.entries.length) continue;
    return id;
  }
  return null;
}

// Teksten på Neste-knappen, som nextLabel i prototypen. names: navnene på jurygruppene (ID → navn).
export function nextLabel(c, result, opts, names = {}, now = Date.now()) {
  const n = c.entries.length;
  if (!n) return "Ingen bidrag";
  const top = topOf(opts);
  const outside = (what, len) => `${what} utenfor topp ${top} (${bulk(opts, len)} bidrag)`;
  const webNext = opts.webWeight > 0 ? "Gå videre til internett" : "Gå videre til salen";
  if ((c.phase === "ready" || c.phase === "open") && !c.presented) return c.show < n - 1 ? `Vis bidrag ${c.show + 2} av ${n}` : "Avslutt presentasjonen";
  if (c.phase === "jury") {
    if (result && groupMode(opts, result)) {
      const gid = result.activeGroups[c.jg];
      const g = names[gid] ?? "Juryen";
      const len = result.order.groupReveal[gid].length;
      if (c.jStep === 0 && bulk(opts, len)) return outside(`${g}: poengene`, len);
      if (c.jStep < len) return opts.whyFirst && c.sub === 0 ? `${g}: neste begrunnelse (${c.jStep + 1}/${len})` : `${g}: vis poengene (${c.jStep + 1}/${len})`;
      if (c.jg < result.activeGroups.length - 1) return `Videre til ${names[result.activeGroups[c.jg + 1]] ?? "neste jurygruppe"}`;
      return webNext;
    }
    if (c.jStep >= n) return webNext;
    if (c.jStep === 0 && bulk(opts, n)) return outside("Jurypoengene", n);
    return opts.whyFirst && c.sub === 0 ? `Neste bidrag med juryens begrunnelse (${c.jStep + 1}/${n})` : `Vis jurypoengene (${c.jStep + 1}/${n})`;
  }
  if (c.phase === "web") {
    if (opts.webAll) return c.wStep === 0 ? "Vis poengene fra internett" : "Gå videre til salen";
    if (c.wStep === 0 && bulk(opts, n)) return outside("Poengene fra internett", n);
    return c.wStep < n ? `Neste poeng fra internett (${c.wStep + 1}/${n})` : "Gå videre til salen";
  }
  if (c.phase === "pub" && c.pStep === 0 && bulk(opts, n)) return outside("Poengene fra salen", n);
  if (c.phase === "pub") return c.pStep < n ? `Neste poeng fra salen (${c.pStep + 1}/${n})` : "Vis endelig resultat";
  if (c.phase === "done") {
    const p = c.pod ?? 0;
    const mx = Math.min(3, n);
    if (p >= mx) return "Kåringen er ferdig";
    if (p === mx - 1) return "Vis vinneren";
    return p === 0 ? `Til pallen: ${mx}. plass` : `Vis ${mx - p}. plass`;
  }
  if (c.phase === "open" && !(c.closeAt && now >= c.closeAt)) return "Steng stemmingen og start juryen";
  return "Start juryens avsløring";
}

const fmt1 = (t) => (Math.round(t * 10) / 10).toLocaleString("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const ptxt = (v) => (v == null ? "" : Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : fmt1(v));

// Kunngjøringen over tavla på storskjermen, som renderScreen i prototypen (#sAnn og #sWhy). Gir
// { chip: { kind: "cj" | "cw" | "cp", value } | null, text, mult, why: [{ group, text }] | string | null }.
// d: { last, names (gruppe-ID → navn), titles (ID → tittel), reasons (ID → { gruppe-ID → tekst }), webVotes (ID → antall),
//      catName, mode }
export function announcement(c, result, opts, d) {
  const L = d.last;
  const title = L ? d.titles[L.id] : null;
  const gmode = result ? groupMode(opts, result) : false;
  const m = result?.weights.m ?? { j: 1, w: 1, p: 1 };
  const mult = (raw, mul) => (d.mode === "prop" || mul === 1 ? "" : `(${Number.isInteger(raw) ? `${raw} × ${mul}` : "delt plass"})`);
  const web = Object.values(d.webVotes ?? {}).reduce((a, b) => a + b, 0);
  if (c.phase === "done") return { chip: null, text: `Endelig resultat i ${d.catName.toLowerCase()}`, why: null };
  // Poengene til alle utenfor topp N i ett steg
  if (L?.ids && c.phase === { j: "jury", w: "web", p: "pub" }[L.kind]) {
    const from = L.gid && gmode ? d.names[L.gid] : { j: "juryen", w: "internett", p: "salen" }[L.kind];
    return { chip: null, text: `Poengene fra ${from} til ${L.ids.length} bidrag utenfor topp ${L.top}`, why: `Nå kommer topp ${L.top}, ett og ett bidrag.` };
  }
  if (c.phase === "jury" && L && title) {
    const gid = L.gid && gmode ? L.gid : null;
    const value = gid ? result.groupPoints[gid][L.id] : result.rows.find((r) => r.id === L.id).jury;
    const n = result.activeGroups.length;
    const row = result.rows.find((r) => r.id === L.id);
    const jm = gid
      ? (result.groupSums?.[gid]?.[L.id] == null ? "" : `(${result.groupSums[gid][L.id]} av 40 hos ${d.names[gid]})`)
      : n > 1 ? `(snitt ${ptxt(row.jurySum)} av 40 fra ${n} juryer)` : d.mode === "rank" ? mult(result.raw.jury[L.id], m.j) : `(jurysum ${ptxt(row.jurySum)} av 40)`;
    const why = Object.entries(d.reasons?.[L.id] ?? {}).filter(([g, t]) => t && (!gid || g === gid)).map(([g, t]) => ({ group: d.names[g] ?? "", text: t }));
    return { chip: { kind: "cj", value }, text: ` poeng fra ${gid ? d.names[gid] : "juryen"} til «${title}»`, mult: jm, why };
  }
  if (c.phase === "jury" && gmode && c.jStep === 0) return { chip: null, text: `Juryen fra ${d.names[result.activeGroups[c.jg]]} gir sine poeng`, why: null };
  if (c.phase === "jury") return { chip: null, text: "Juryens poeng avsløres fra lavest til høyest", why: null };
  if (c.phase === "web" && c.wStep === 0) return { chip: null, text: "Juryen er ferdig. Nå kommer stemmene fra internett", why: null };
  if (c.phase === "web" && L && title) {
    const row = result.rows.find((r) => r.id === L.id);
    const why = opts.webAll ? `${web} stemmer fra hele landet, regnet om til poeng for alle bidragene på én gang.` : `${d.webVotes?.[L.id] ?? 0} av ${web} stemmer fra hele landet.`;
    return { chip: { kind: "cw", value: row.web }, text: ` poeng fra internett til «${title}»`, mult: mult(result.raw.web[L.id], m.w), why };
  }
  if (c.phase === "pub" && L && title) {
    const row = result.rows.find((r) => r.id === L.id);
    return { chip: { kind: "cp", value: row.hall }, text: ` poeng fra salen til «${title}»`, mult: mult(result.raw.hall[L.id], m.p), why: null };
  }
  return { chip: null, text: "Til slutt: salens stemmer!", why: null };
}

const PHASE = { ready: "Stemmingen i salen er ikke åpnet", open: "Stemmingen i salen er åpen", jury: "Juryens poeng", web: "Poeng fra internett", pub: "Poeng fra salen", done: "Endelig resultat" };
export const phaseText = (phase) => PHASE[phase];

// «På skjermen nå» på fjernkontrollen, som nowText i prototypen
export function nowText(st, c, d, ann, now = Date.now()) {
  if (st.pause) return "Pauseskjerm";
  if (st.showJoin) return "Stor QR-kode";
  if (st.showAll) return "Alle vinnere";
  if (st.showThanks) return "Takk til juryen og sponsorene";
  const n = c.entries.length;
  const cn = d.catName;
  let t;
  if (c.phase === "ready" || c.phase === "open") {
    t = c.show >= 0 && c.show < n ? `${cn}: viser bidrag ${c.show + 1} av ${n} («${d.titles[c.entries[c.show]]}»)` : `${cn}: oversikt, ${c.phase === "open" ? "stemmingen er åpen" : "stemmingen er ikke åpnet"}`;
  } else if (c.phase === "done") t = c.pod ? `${cn}: pallen` : `${cn}: endelig resultat`;
  else if (c.phase === "jury" && c.sub === 1) t = `${cn}: juryens begrunnelse vises`;
  else t = `${cn}: ${(`${ann.chip ? ptxt(ann.chip.value) : ""}${ann.text}${ann.mult ? ` ${ann.mult}` : ""}`).trim() || PHASE[c.phase]}`;
  if (c.phase === "open" && c.closeAt) t += now >= c.closeAt ? " · stemmingen er stengt" : ` · stenger om ${mmss(c.closeAt - now)}`;
  return t;
}
const mmss = (ms) => {
  const t = Math.ceil(ms / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
