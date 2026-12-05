// Kåringen som tilstandsmaskin (src/show.js): hvert steg sammenlignes med next() og calc() i prototypen, med de
// samme dataene, så rekkefølgen og poengene som vises, blir de samme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { score } from "../src/scoring.js";
import { freshCategory, next, visible, juryColumns, podium, pendingReason, nextLabel, announcement, categoryDone, followingCategory } from "../src/show.js";

const proto = readFileSync(new URL("../reference/prototype.html", import.meta.url), "utf8");
const cut = (from, to) => proto.slice(proto.indexOf(from), proto.indexOf(to));
const calcSource = cut("function calc(c,full){", "const mult=(r,m)=>");
const nextEnd = proto.indexOf("\n}\n", proto.indexOf("function next(){")) + 2;
const nextFn = proto.slice(proto.indexOf("function next(){"), nextEnd);
const labelEnd = proto.indexOf("\n}\n", proto.indexOf("function nextLabel(c){")) + 2;
const labelFn = proto.slice(proto.indexOf("function nextLabel(c){"), labelEnd);

const makeProto = new Function(
  "state",
  `const PTS=[12,10,8,7,6,5,4,3,2,1];const G_=()=>(state.jury&&state.jury.groups)||[];
   const wS=()=>Math.max(0,100-state.wJ-state.wN);const cur=()=>state.cats[state.cat];
   const CAT={foto:{name:'Foto'}};const snap=()=>{};const logAdd=()=>{};const push=()=>{};const fanfare=()=>{};
   const locked=c=>!(c.phase==='ready'||c.phase==='open');const isClosed=c=>c.phase==='open'&&!!c.closeAt&&Date.now()>=c.closeAt;
   ${calcSource};${nextFn};${labelFn};return {calc,next,nextLabel};`,
);

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function randomCase(seed) {
  const r = rng(seed);
  const n = 1 + Math.floor(r() * 9);
  const ng = 1 + Math.floor(r() * 3);
  const entries = Array.from({ length: n }, (_, i) => ({ id: `e${i + 1}` }));
  const groups = Array.from({ length: ng }, (_, i) => ({ id: `g${i + 1}`, share: 25 + Math.floor(r() * 4) * 25 }));
  const scores = {};
  for (const e of entries) {
    scores[e.id] = {};
    for (const g of groups) scores[e.id][g.id] = { sc: [0, 0, 0, 0].map(() => 1 + Math.floor(r() * 10)), inh: r() < 0.1 };
  }
  const votes = () => Object.fromEntries(entries.map((e) => [e.id, Math.floor(r() * 6)]));
  const settings = { mode: ["rank", "hybrid", "prop"][Math.floor(r() * 3)], wJ: 60, wN: r() < 0.3 ? 0 : 10 };
  const opts = { whyFirst: r() < 0.5, juryReveal: r() < 0.7 ? "group" : "all", webWeight: settings.wN, webAll: r() < 0.3, topN: [0, 1, 2, 3, 5, undefined][Math.floor(r() * 6)] };
  return { entries, groups, scores, hall: votes(), web: votes(), settings, opts };
}

function protoState(x) {
  const c = {
    entries: x.entries.map((e) => ({ id: e.id, g: x.scores[e.id] })),
    votes: x.hall, web: x.web, phase: "open", wStep: 0, jStep: 0, pStep: 0, sub: 0, show: -1, presented: false,
  };
  return {
    cat: "foto", cats: { foto: c }, jury: { groups: x.groups.map((g) => ({ id: g.id, name: g.id, share: { foto: g.share } })) },
    mode: x.settings.mode, wJ: x.settings.wJ, wN: x.settings.wN, jReveal: x.opts.juryReveal, whyFirst: x.opts.whyFirst, webAll: x.opts.webAll, topN: x.opts.topN,
  };
}

test("hvert steg i kåringen viser det samme som prototypen, 200 tilfeldige kategorier", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const x = randomCase(seed);
    const ps = protoState(x);
    const p = makeProto(ps);
    let c = { ...freshCategory(x.entries.map((e) => e.id)), phase: "open" };
    let result = null;
    for (let step = 0; step < 200; step++) {
      // Prototypen
      p.next();
      const pc = ps.cats.foto;
      // Vår
      let r = next(c, result, x.opts);
      if (r.needsResult) {
        result = score({ entries: x.entries, groups: x.groups, scores: x.scores, hall: x.hall, web: x.web, settings: x.settings });
        r = next(c, result, x.opts);
      }
      c = r.c;
      const where = `seed ${seed}, steg ${step}, fase ${c.phase}`;
      assert.equal(c.phase, pc.phase, where);
      assert.equal(c.sub, pc.sub ?? 0, `sub, ${where}`);
      const mine = Object.fromEntries(visible(c, result, x.opts).map((v) => [v.id, v]));
      for (const row of makeProto(ps).calc(pc).rows) {
        assert.equal(mine[row.id].jury ?? null, row.j, `jury ${row.id}, ${where}`);
        assert.equal(mine[row.id].web ?? null, row.w, `internett ${row.id}, ${where}`);
        assert.equal(mine[row.id].hall ?? null, row.p, `salen ${row.id}, ${where}`);
        // Kolonnene per jurygruppe (gruppe for gruppe): summen er juryens poeng, og ingen gruppe har poeng før juryen
        const by = mine[row.id].juryBy;
        if (by) {
          const shown = Object.values(by).filter((v) => v != null);
          assert.equal(shown.reduce((a, v) => a + v, 0), row.j ?? 0, `kolonnene ${row.id}, ${where}`);
          if (row.j == null) assert.equal(shown.length, 0, `ingen jurypoeng før de er avslørt, ${row.id}, ${where}`);
        }
      }
      if (r.last) assert.deepEqual({ ...r.last }, { ...ps.last }, `siste, ${where}`);
      const names = Object.fromEntries(x.groups.map((g) => [g.id, g.id]));
      assert.equal(nextLabel(c, result, x.opts, names), p.nextLabel(pc), `knappen, ${where}`);
      if (c.phase === "done" && c.pod >= Math.min(3, c.entries.length)) break;
    }
    assert.equal(c.phase, "done", `seed ${seed} kom til podiet`);
  }
});

test("presentasjon, begrunnelse før poeng, og podiet fra tredje plass", () => {
  const entries = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const scores = { a: { g: { sc: [9, 9, 9, 9] } }, b: { g: { sc: [5, 5, 5, 5] } }, c: { g: { sc: [7, 7, 7, 7] } } };
  const result = score({ entries, groups: [{ id: "g", share: 100 }], scores, hall: { b: 3 }, web: {}, settings: { mode: "rank", wJ: 60, wN: 0 } });
  const opts = { whyFirst: true, juryReveal: "group", webWeight: 0 };
  let c = { ...freshCategory(["a", "b", "c"]), phase: "open" };
  const step = () => (c = next(c, result, opts).c);
  step();
  assert.equal(c.show, 0);
  step(); step(); step();
  assert.equal(c.presented, true);
  assert.equal(nextLabel(c, result, opts), "Steng stemmingen og start juryen");
  step();
  assert.equal(c.phase, "jury");
  step();
  assert.deepEqual(pendingReason(c, result, opts), { id: "b", gid: null }, "svakeste først");
  step();
  assert.equal(visible(c, result, opts).find((v) => v.id === "b").jury, 48);
  while (c.phase !== "done") step();
  assert.deepEqual(podium(c, result).map((p) => p.shown), [false, false, false]);
  step();
  assert.deepEqual(podium(c, result).map((p) => [p.place, p.shown]), [[1, false], [2, false], [3, true]]);
  step(); step();
  assert.equal(nextLabel(c, result, opts), "Kåringen er ferdig");
});

test("topp N: de andre får poengene samlet i ett steg, så topp N én og én, i hver runde", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const entries = ids.map((id) => ({ id }));
  const scores = Object.fromEntries(ids.map((id, i) => [id, { g: { sc: [i + 1, i + 1, i + 1, i + 1] } }]));
  const votes = Object.fromEntries(ids.map((id, i) => [id, i]));
  const result = score({ entries, groups: [{ id: "g", share: 100 }], scores, hall: votes, web: votes, settings: { mode: "rank", wJ: 60, wN: 10 } });
  const opts = { whyFirst: true, juryReveal: "group", webWeight: 10, webAll: false, topN: 3 };
  let c = { ...freshCategory(ids), phase: "jury" };
  const step = () => {
    const r = next(c, result, opts);
    c = r.c;
    return r.last;
  };
  assert.equal(nextLabel(c, result, opts), "Jurypoengene utenfor topp 3 (4 bidrag)");
  const bulkJury = step();
  assert.deepEqual(bulkJury, { ids: ["a", "b", "c", "d"], kind: "j", top: 3 }, "de fire svakeste samlet, uten begrunnelse");
  assert.equal(c.sub, 0);
  const ann = announcement(c, result, opts, { last: bulkJury, names: {}, titles: {}, reasons: {}, webVotes: {}, catName: "Foto", mode: "rank" });
  assert.deepEqual(ann, { chip: null, text: "Poengene fra juryen til 4 bidrag utenfor topp 3", why: "Nå kommer topp 3, ett og ett bidrag." });
  assert.deepEqual(visible(c, result, opts).filter((v) => v.jury != null).map((v) => v.id).sort(), ["a", "b", "c", "d"]);
  assert.equal(nextLabel(c, result, opts), "Neste bidrag med juryens begrunnelse (5/7)");
  step();
  assert.deepEqual(pendingReason(c, result, opts), { id: "e", gid: null }, "så topp 3 med begrunnelse");
  for (let i = 0; i < 5; i++) step();
  assert.equal(c.phase, "jury");
  assert.equal(nextLabel(c, result, opts), "Gå videre til internett");
  step();
  assert.equal(nextLabel(c, result, opts), "Poengene fra internett utenfor topp 3 (4 bidrag)");
  assert.equal(step().ids.length, 4);
  for (let i = 0; i < 4; i++) step();
  assert.equal(c.phase, "pub");
  assert.equal(nextLabel(c, result, opts), "Poengene fra salen utenfor topp 3 (4 bidrag)");
  assert.equal(step().kind, "p");
  assert.equal(c.pStep, 4);
  // Med topN 0 vises alle enkeltvis, som før
  let d = { ...freshCategory(ids), phase: "jury" };
  d = next(d, result, { ...opts, topN: 0 }).c;
  assert.equal(d.sub, 1, "begrunnelsen for det svakeste først");
});

// Alle kategoriene etter hverandre: hvor Neste går når pallen er ferdig
test("categoryDone: ferdig når hele pallen er vist", () => {
  const c = (n, phase, pod) => ({ ...freshCategory(Array.from({ length: n }, (_, i) => `e${i}`)), phase, pod });
  assert.equal(categoryDone(c(5, "done", 3)), true);
  assert.equal(categoryDone(c(5, "done", 2)), false);
  assert.equal(categoryDone(c(2, "done", 2)), true, "to bidrag gir to plasser på pallen");
  assert.equal(categoryDone(c(5, "pub", 0)), false);
  assert.equal(categoryDone(c(0, "done", 0)), false);
});

test("followingCategory: neste som ikke er ferdig, så fra starten, og hopper over klargjorte uten bidrag", () => {
  const order = ["foto", "film", "reels"];
  const done = { ...freshCategory(["a", "b", "c"]), phase: "done", pod: 3, prepared: true };
  const ready = { ...freshCategory(["x"]), prepared: true };
  const empty = { ...freshCategory([]), prepared: true };
  const unprepared = freshCategory([]);
  assert.equal(followingCategory(order, { foto: done, film: ready, reels: ready }, "foto"), "film");
  assert.equal(followingCategory(order, { foto: done, film: empty, reels: ready }, "foto"), "reels");
  assert.equal(followingCategory(order, { foto: done, film: unprepared, reels: ready }, "foto"), "film", "klargjøres når kåringen går dit");
  assert.equal(followingCategory(order, { foto: ready, film: done, reels: done }, "reels"), "foto", "fra starten");
  assert.equal(followingCategory(order, { foto: done, film: done, reels: empty }, "film"), null);
  assert.equal(followingCategory(order, { foto: done, film: done, reels: done }, "reels"), null);
});

test("tavla: én kolonne per jury når de gir poeng gruppe for gruppe, og summen er den samme", () => {
  const ids = ["a", "b", "c"];
  const entries = ids.map((id) => ({ id }));
  const scores = {
    a: { f: { sc: [9, 9, 9, 9] }, p: { sc: [5, 5, 5, 5] } },
    b: { f: { sc: [5, 5, 5, 5] }, p: { sc: [9, 9, 9, 9] } },
    c: { f: { sc: [7, 7, 7, 7] }, p: { inh: true, sc: [null, null, null, null] } },
  };
  const groups = [{ id: "f", share: 50 }, { id: "p", share: 50 }];
  const result = score({ entries, groups, scores, hall: {}, web: {}, settings: { mode: "rank", wJ: 60, wN: 0 } });
  const opts = { whyFirst: false, juryReveal: "group", webWeight: 0 };
  assert.deepEqual(juryColumns(opts, result), ["f", "p"]);
  assert.equal(juryColumns({ ...opts, juryReveal: "all" }, result), null, "samlet: én Jury-kolonne");
  assert.equal(visible({ ...freshCategory(ids), phase: "jury" }, result, { ...opts, juryReveal: "all" })[0].juryBy, null);
  let c = { ...freshCategory(ids), phase: "jury" };
  const step = () => (c = next(c, result, opts).c);
  const check = () => {
    for (const r of visible(c, result, opts)) {
      const sum = Object.values(r.juryBy).reduce((a, v) => a + (v ?? 0), 0);
      assert.equal(sum, r.jury ?? 0, `summen av kolonnene er juryens poeng for ${r.id}`);
    }
  };
  step();
  check();
  const first = visible(c, result, opts).find((r) => r.juryBy.f != null);
  assert.ok(first, "den første juryen har gitt poeng");
  assert.equal(first.juryBy.p, null, "den andre juryen har ikke gitt poeng ennå");
  while (c.phase === "jury") { step(); check(); }
  const after = Object.fromEntries(visible(c, result, opts).map((r) => [r.id, r.juryBy]));
  assert.equal(after.c.p, null, "inhabil gir ingen poeng i kolonnen");
  assert.ok(after.a.f > 0 && after.a.p > 0 && after.b.f > 0 && after.b.p > 0);
});
