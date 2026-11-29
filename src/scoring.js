// Poengberegningen for konkurransen: ren logikk uten avhengigheter, så den kan testes alene og brukes likt i Workeren,
// på storskjermen og i publiseringen. Reglene er de samme som `calc` i reference/prototype.html, og testene
// (test/scoring.test.js) sammenligner med prototypen.
//
// Inndata for én kategori:
//   entries   [{ id }] i fast rekkefølge (rekkefølgen avgjør bare helt like resultater)
//   groups    [{ id, share }] der share er prosenten gruppen teller i denne kategorien
//   scores    { [entryId]: { [groupId]: { sc: [n, n, n, n] | med null, inh: bool } } }
//   hall      { [entryId]: antall stemmer i salen }
//   web       { [entryId]: antall stemmer på internett }
//   settings  { mode: "rank" | "hybrid" | "prop", wJ, wN } der wJ og wN er prosent (salen får resten)
//
// Utdata: poeng per bidrag (jury, sal, internett, sum) og rekkefølgene for avsløringen.

export const PLACE_POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1];
export const MODES = ["rank", "hybrid", "prop"];

// Vektene i hele tiere, som i prototypen. Salen får det som er igjen.
export function weights({ wJ, wN }) {
  const j = Math.round((Number(wJ) || 0) / 10) * 10;
  const n = Math.round((Number(wN) || 0) / 10) * 10;
  const p = Math.max(0, 100 - j - n);
  return { jury: j, web: n, hall: p, m: { j: j / 10, w: n / 10, p: p / 10 } };
}

// Plasspoeng etter antall: plass 1–10 gir 12, 10, 8 … 1. Likt antall deler poengene for plassene de dekker. 0 gir 0.
export function placePoints(entries, box) {
  const count = (e) => box[e.id] || 0;
  const sorted = [...entries].sort((a, b) => count(b) - count(a));
  const out = {};
  let i = 0;
  while (i < sorted.length) {
    const v = count(sorted[i]);
    let j = i;
    while (j < sorted.length && count(sorted[j]) === v) j++;
    let sum = 0;
    for (let q = i; q < j; q++) sum += PLACE_POINTS[q] || 0;
    for (let q = i; q < j; q++) out[sorted[q].id] = v > 0 ? sum / (j - i) : 0;
    i = j;
  }
  return out;
}

// Summen av de fire kriteriene fra én gruppe, eller null når gruppen er inhabil eller ikke har gitt alle poengene.
export function groupSum(scores, entryId, groupId) {
  const x = scores?.[entryId]?.[groupId];
  if (!x || x.inh || !Array.isArray(x.sc) || x.sc.length === 0 || x.sc.some((v) => v == null)) return null;
  return x.sc.reduce((a, b) => a + b, 0);
}

export function score({ entries, groups = [], scores = {}, hall = {}, web = {}, settings }) {
  const es = entries;
  const mode = MODES.includes(settings.mode) ? settings.mode : "rank";
  const w = weights(settings);
  const share = (g) => Math.max(0, Number(g.share) || 0);
  const gsum = (e, g) => groupSum(scores, e.id, g.id);
  const index = new Map(es.map((e, i) => [e.id, i]));

  // Gruppene som teller: andel over 0 og minst ett ferdig vurdert bidrag
  const active = groups.filter((g) => share(g) > 0 && es.some((e) => gsum(e, g) != null));

  // Hver gruppes poeng på skalaen 0–12
  const gp = {};
  for (const g of active) {
    const o = {};
    const vals = es.map((e) => gsum(e, g)).filter((v) => v != null);
    const mn = Math.min(...vals);
    const mx = Math.max(...vals);
    if (mode === "rank") {
      const box = {};
      for (const e of es) {
        const v = gsum(e, g);
        box[e.id] = v == null ? 0 : 1 + v;
      }
      Object.assign(o, placePoints(es, box));
    }
    for (const e of es) {
      const v = gsum(e, g);
      if (v == null) o[e.id] = null;
      else if (mode === "hybrid") o[e.id] = mx > mn ? (12 * (v - mn)) / (mx - mn) : 12;
      else if (mode === "prop") o[e.id] = mx ? (12 * v) / mx : 0;
    }
    gp[g.id] = o;
  }

  // Juryen: hver gruppe vektes med sin andel blant gruppene som har vurdert bidraget, ganget med juryvekten og rundet
  // per gruppe. Er en gruppe inhabil eller har ikke levert, fordeles andelen på de andre.
  const groupPoints = Object.fromEntries(active.map((g) => [g.id, {}]));
  const juryCombined = {};
  const juryRaw = {};
  for (const e of es) {
    const present = active.filter((g) => gp[g.id][e.id] != null);
    const ss = present.reduce((a, g) => a + share(g), 0);
    for (const g of present) groupPoints[g.id][e.id] = Math.round((share(g) / ss) * gp[g.id][e.id] * w.m.j);
    juryCombined[e.id] = ss ? present.reduce((a, g) => a + (share(g) / ss) * gp[g.id][e.id], 0) : null;
    const raws = present.map((g) => gsum(e, g));
    juryRaw[e.id] = raws.length ? raws.reduce((a, b) => a + b, 0) / raws.length : null;
  }
  const juryKey = (e) => (juryCombined[e.id] == null ? -1 : juryCombined[e.id] + (juryRaw[e.id] || 0) / 1e4);
  const juryOrder = [...es].sort((a, b) => juryKey(b) - juryKey(a) || index.get(a.id) - index.get(b.id)).map((e) => e.id);
  const juryRank = new Map(juryOrder.map((id, i) => [id, i]));

  const jury = {};
  for (const e of es) jury[e.id] = active.reduce((a, g) => a + (groupPoints[g.id][e.id] ?? 0), 0);

  // Salen og internett
  let hallPts;
  let webPts;
  if (mode === "prop") {
    const maxV = Math.max(0, ...es.map((e) => hall[e.id] || 0));
    const maxW = Math.max(0, ...es.map((e) => web[e.id] || 0));
    hallPts = Object.fromEntries(es.map((e) => [e.id, maxV ? (12 * (hall[e.id] || 0)) / maxV : 0]));
    webPts = Object.fromEntries(es.map((e) => [e.id, maxW ? (12 * (web[e.id] || 0)) / maxW : 0]));
  } else {
    hallPts = placePoints(es, hall);
    webPts = placePoints(es, web);
  }
  const raw = { jury: { ...juryCombined }, hall: { ...hallPts }, web: { ...webPts } };
  for (const e of es) {
    hallPts[e.id] = Math.round(hallPts[e.id] * w.m.p);
    webPts[e.id] = Math.round(webPts[e.id] * w.m.w);
  }

  // Rekkefølgene for avsløringen, fra lavest til høyest
  const juryReveal = [...juryOrder].reverse();
  const groupReveal = {};
  for (const g of active) {
    groupReveal[g.id] = es
      .filter((e) => groupPoints[g.id][e.id] != null)
      .sort((a, b) => gp[g.id][a.id] - gp[g.id][b.id] || gsum(a, g) - gsum(b, g) || index.get(b.id) - index.get(a.id))
      .map((e) => e.id);
  }
  const ascending = (box) =>
    [...es].sort((a, b) => box[a.id] - box[b.id] || juryRank.get(b.id) - juryRank.get(a.id)).map((e) => e.id);

  // Sluttresultatet: summen, og ved likt resultat juryens rangering
  const rows = es.map((e) => ({
    id: e.id,
    jury: jury[e.id],
    hall: hallPts[e.id],
    web: webPts[e.id],
    total: jury[e.id] + hallPts[e.id] + webPts[e.id],
    jurySum: juryRaw[e.id] == null ? null : Math.round(juryRaw[e.id] * 10) / 10,
    votesHall: hall[e.id] || 0,
    votesWeb: web[e.id] || 0,
  }));
  rows.sort((a, b) => b.total - a.total || juryRank.get(a.id) - juryRank.get(b.id));

  return {
    rows,
    weights: w,
    mode,
    activeGroups: active.map((g) => g.id),
    groupPoints,
    // Summen av kriteriene per gruppe og bidrag, til teksten på storskjermen («33 av 40 hos …»)
    groupSums: Object.fromEntries(active.map((g) => [g.id, Object.fromEntries(es.map((e) => [e.id, gsum(e, g)]))])),
    raw,
    order: { juryReveal, groupReveal, webReveal: ascending(webPts), hallReveal: ascending(hallPts), juryRank: juryOrder },
  };
}
