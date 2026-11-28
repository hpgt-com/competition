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

// Neste steg. state: { cat, last, pause, showJoin }, c: tilstanden for kategorien, result: fra score() når avsløringen
// har startet (ellers null), opts: { whyFirst, juryReveal, webWeight }. Gir { c, last, needsResult } der needsResult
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
      if (c.jStep < list.length) {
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
    if (c.wStep < n) {
      last = { id: result.order.webReveal[c.wStep], kind: "w" };
      c.wStep++;
    } else {
      c.phase = "pub";
      c.pStep = 0;
    }
    return { c, last };
  }
  if (c.phase === "pub") {
    if (c.pStep < n) {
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

// Hva som er synlig nå: poeng per bidrag fra juryen, internett og salen, og summen. Bare det som er avslørt.
export function visible(c, result, opts) {
  const ids = c.entries;
  const jury = {};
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
          for (const id of shown) jury[id] = (jury[id] ?? 0) + result.groupPoints[gid][id];
        });
      } else for (const id of result.order.juryReveal.slice(0, c.jStep)) jury[id] = r[id].jury;
    } else if (after) for (const id of ids) jury[id] = r[id].jury;
    const webShown = c.phase === "web" ? result.order.webReveal.slice(0, c.wStep) : ["pub", "done"].includes(c.phase) ? ids : [];
    for (const id of webShown) web[id] = r[id].web;
    const hallShown = c.phase === "pub" ? result.order.hallReveal.slice(0, c.pStep) : c.phase === "done" ? ids : [];
    for (const id of hallShown) hall[id] = r[id].hall;
  }
  const rank = new Map((result?.order.juryRank ?? ids).map((id, i) => [id, i]));
  const rows = ids.map((id, idx) => ({
    id,
    jury: jury[id] ?? null,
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

// Teksten på knappen for neste steg i kontrollen
export function nextLabel(c, result, opts) {
  const n = c.entries.length;
  if (!n) return "Ingen bidrag";
  if (c.phase === "ready" || c.phase === "open") return c.presented ? "Start avsløringen (låser salen)" : c.show < n - 1 ? "Vis neste bidrag" : "Ferdig med presentasjonen";
  if (c.phase === "jury") {
    if (result && groupMode(opts, result)) {
      const list = result.order.groupReveal[result.activeGroups[c.jg]];
      if (c.jStep < list.length) return opts.whyFirst && c.sub === 0 ? "Vis begrunnelse" : "Vis juryens poeng";
      return c.jg < result.activeGroups.length - 1 ? "Neste jurygruppe" : "Til publikum";
    }
    if (c.jStep < n) return opts.whyFirst && c.sub === 0 ? "Vis begrunnelse" : "Vis juryens poeng";
    return "Til publikum";
  }
  if (c.phase === "web") return c.wStep < n ? "Vis neste fra internett" : "Til salen";
  if (c.phase === "pub") return c.pStep < n ? "Vis neste fra salen" : "Til podiet";
  return c.pod < Math.min(3, n) ? `Vis ${Math.min(3, n) - c.pod}. plass` : "Ferdig";
}
