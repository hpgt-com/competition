// Poengberegningen (src/scoring.js): hver regel for seg, og sammenligning med `calc` i reference/prototype.html på
// tilfeldige data, med én og flere jurygrupper i alle tre modusene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { score, placePoints, weights, groupSum, PLACE_POINTS } from "../src/scoring.js";

const ids = (n) => Array.from({ length: n }, (_, i) => ({ id: `e${i + 1}` }));
const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]));
const rank = { mode: "rank", wJ: 60, wN: 10 };

test("plasspoeng 12, 10, 8 … 1, og 0 etter tiende plass og uten stemmer", () => {
  const es = ids(12);
  const box = Object.fromEntries(es.map((e, i) => [e.id, 100 - i]));
  const p = placePoints(es, box);
  assert.deepEqual(es.map((e) => p[e.id]), [...PLACE_POINTS, 0, 0]);
  assert.equal(placePoints(ids(2), { e1: 3 }).e2, 0, "ingen stemmer gir 0");
});

test("likt antall deler plasspoengene", () => {
  const p = placePoints(ids(4), { e1: 5, e2: 5, e3: 2, e4: 2 });
  assert.equal(p.e1, 11);
  assert.equal(p.e2, 11);
  assert.equal(p.e3, 7.5);
  assert.equal(p.e4, 7.5);
});

test("vektene rundes til tiere, og salen får resten", () => {
  assert.deepEqual(weights({ wJ: 60, wN: 10 }), { jury: 60, web: 10, hall: 30, m: { j: 6, w: 1, p: 3 } });
  assert.deepEqual(weights({ wJ: 64, wN: 0 }).m, { j: 6, w: 0, p: 4 });
  assert.equal(weights({ wJ: 80, wN: 40 }).hall, 0, "aldri negativ");
});

test("gruppesum er null ved inhabilitet eller manglende poeng", () => {
  const s = { e1: { g1: { sc: [5, 6, 7, 8] }, g2: { sc: [5, null, 7, 8] }, g3: { sc: [1, 1, 1, 1], inh: true } } };
  assert.equal(groupSum(s, "e1", "g1"), 26);
  assert.equal(groupSum(s, "e1", "g2"), null);
  assert.equal(groupSum(s, "e1", "g3"), null);
  assert.equal(groupSum(s, "e2", "g1"), null);
});

test("én jurygruppe, salen og internett med vektene, hele tall", () => {
  const entries = ids(3);
  const scores = { e1: { g1: { sc: [9, 9, 9, 9] } }, e2: { g1: { sc: [7, 7, 7, 7] } }, e3: { g1: { sc: [5, 5, 5, 5] } } };
  const r = score({ entries, groups: [{ id: "g1", share: 100 }], scores, hall: { e3: 10, e2: 4 }, web: { e2: 9 }, settings: rank });
  const x = byId(r.rows);
  assert.deepEqual([x.e1.jury, x.e2.jury, x.e3.jury], [72, 60, 48]);
  assert.deepEqual([x.e1.hall, x.e2.hall, x.e3.hall], [0, 30, 36]);
  assert.deepEqual([x.e1.web, x.e2.web, x.e3.web], [0, 12, 0]);
  assert.deepEqual(r.rows.map((row) => row.id), ["e2", "e3", "e1"]);
  for (const row of r.rows) for (const k of ["jury", "hall", "web", "total"]) assert.ok(Number.isInteger(row[k]), k);
});

test("delt plass gir hele tall etter vekting", () => {
  const r = score({ entries: ids(2), hall: { e1: 3, e2: 3 }, settings: { mode: "rank", wJ: 60, wN: 10 } });
  assert.deepEqual(r.rows.map((row) => row.hall), [33, 33], "11 × 3");
});

test("to jurygrupper vektes med andelen i kategorien", () => {
  const scores = {
    e1: { g1: { sc: [10, 10, 10, 10] }, g2: { sc: [1, 1, 1, 1] } },
    e2: { g1: { sc: [1, 1, 1, 1] }, g2: { sc: [10, 10, 10, 10] } },
  };
  const groups = [{ id: "g1", share: 75 }, { id: "g2", share: 25 }];
  const r = byId(score({ entries: ids(2), groups, scores, settings: { mode: "rank", wJ: 100, wN: 0 } }).rows);
  // e1: 0,75 × 12 × 10 + 0,25 × 10 × 10 = 90 + 25. e2: 0,75 × 10 × 10 + 0,25 × 12 × 10 = 75 + 30.
  assert.equal(r.e1.jury, 115);
  assert.equal(r.e2.jury, 105);
});

test("inhabil gruppe: de andre gruppene teller for det bidraget", () => {
  const scores = {
    e1: { g1: { sc: [10, 10, 10, 10] }, g2: { sc: [0, 0, 0, 0], inh: true } },
    e2: { g1: { sc: [5, 5, 5, 5] }, g2: { sc: [9, 9, 9, 9] } },
  };
  const groups = [{ id: "g1", share: 50 }, { id: "g2", share: 50 }];
  const r = byId(score({ entries: ids(2), groups, scores, settings: { mode: "rank", wJ: 100, wN: 0 } }).rows);
  assert.equal(r.e1.jury, 120, "bare g1, full andel");
  assert.equal(r.e2.jury, 110, "g1 gir 10 og g2 gir 12, halvparten hver");
});

test("en gruppe som ikke har levert, teller ikke", () => {
  const scores = { e1: { g1: { sc: [8, 8, 8, 8] }, g2: { sc: [null, null, null, null] } }, e2: { g1: { sc: [6, 6, 6, 6] } } };
  const groups = [{ id: "g1", share: 50 }, { id: "g2", share: 50 }];
  const r = score({ entries: ids(2), groups, scores, settings: rank });
  assert.deepEqual(r.activeGroups, ["g1"]);
  assert.equal(byId(r.rows).e1.jury, 72);
});

test("en gruppe med andel 0 i kategorien teller ikke", () => {
  const scores = { e1: { g1: { sc: [8, 8, 8, 8] }, g2: { sc: [1, 1, 1, 1] } }, e2: { g1: { sc: [6, 6, 6, 6] }, g2: { sc: [9, 9, 9, 9] } } };
  const r = score({ entries: ids(2), groups: [{ id: "g1", share: 100 }, { id: "g2", share: 0 }], scores, settings: rank });
  assert.deepEqual(r.activeGroups, ["g1"]);
});

test("ingen jury: alle får 0 fra juryen", () => {
  const r = score({ entries: ids(2), hall: { e1: 1 }, settings: rank });
  assert.deepEqual(r.rows.map((row) => row.jury), [0, 0]);
  assert.equal(r.rows[0].id, "e1");
});

test("likt resultat: juryens rangering avgjør", () => {
  const scores = { e1: { g1: { sc: [5, 5, 5, 5] } }, e2: { g1: { sc: [6, 6, 6, 6] } } };
  // Uten vekt på juryen er alle totaler 0, men e2 har høyere jurysum
  const r = score({ entries: ids(2), groups: [{ id: "g1", share: 100 }], scores, settings: { mode: "rank", wJ: 0, wN: 0 } });
  assert.deepEqual(r.rows.map((row) => row.id), ["e2", "e1"]);
});

test("hybrid: beste får 12, svakeste 0 og resten etter avstand", () => {
  const scores = { e1: { g1: { sc: [10, 10, 10, 10] } }, e2: { g1: { sc: [7, 7, 7, 7] } }, e3: { g1: { sc: [4, 4, 4, 4] } } };
  const r = score({ entries: ids(3), groups: [{ id: "g1", share: 100 }], scores, settings: { mode: "hybrid", wJ: 100, wN: 0 } });
  assert.deepEqual(r.rows.map((row) => row.jury), [120, 60, 0]);
});

test("prop: 12 × eget resultat ÷ beste resultat", () => {
  const r = score({ entries: ids(2), hall: { e1: 10, e2: 5 }, settings: { mode: "prop", wJ: 0, wN: 0 } });
  assert.deepEqual(r.rows.map((row) => row.hall), [120, 60]);
});

test("avsløringen går fra lavest til høyest", () => {
  const scores = { e1: { g1: { sc: [9, 9, 9, 9] } }, e2: { g1: { sc: [3, 3, 3, 3] } }, e3: { g1: { sc: [6, 6, 6, 6] } } };
  const r = score({ entries: ids(3), groups: [{ id: "g1", share: 100 }], scores, hall: { e1: 1, e2: 5, e3: 3 }, web: { e3: 2 }, settings: rank });
  assert.deepEqual(r.order.juryReveal, ["e2", "e3", "e1"]);
  assert.deepEqual(r.order.groupReveal.g1, ["e2", "e3", "e1"]);
  assert.deepEqual(r.order.hallReveal, ["e1", "e3", "e2"]);
  assert.deepEqual(r.order.webReveal, ["e2", "e1", "e3"], "likt (0) avgjøres av juryen: svakest først");
});

// ---- Sammenligning med prototypen ----

// Henter PTS og calc fra prototypen og kjører dem med en tilstand som bare har det calc leser.
const proto = readFileSync(new URL("../reference/prototype.html", import.meta.url), "utf8");
const calcSource = proto.slice(proto.indexOf("function calc(c,full){"), proto.indexOf("const mult=(r,m)=>"));
const makeCalc = new Function(
  "state",
  `const PTS=[12,10,8,7,6,5,4,3,2,1];const G_=()=>(state.jury&&state.jury.groups)||[];` +
    `const wS=()=>Math.max(0,100-state.wJ-state.wN);${calcSource};return calc;`,
);

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function randomCase(seed) {
  const r = rng(seed);
  const n = 1 + Math.floor(r() * 12);
  const ng = 1 + Math.floor(r() * 3);
  const mode = ["rank", "hybrid", "prop"][Math.floor(r() * 3)];
  const wJ = Math.floor(r() * 8) * 10;
  const wN = Math.floor(r() * (10 - wJ / 10)) * 10;
  const entries = ids(n);
  const groups = Array.from({ length: ng }, (_, i) => ({ id: `g${i + 1}`, share: Math.floor(r() * 4) * 25 }));
  const scores = {};
  for (const e of entries) {
    scores[e.id] = {};
    for (const g of groups) {
      if (r() < 0.1) continue;
      scores[e.id][g.id] = { sc: [0, 0, 0, 0].map(() => (r() < 0.05 ? null : 1 + Math.floor(r() * 10))), inh: r() < 0.1 };
    }
  }
  const votes = () => Object.fromEntries(entries.map((e) => [e.id, r() < 0.2 ? 0 : Math.floor(r() * 8)]));
  return { entries, groups, scores, hall: votes(), web: votes(), settings: { mode, wJ, wN } };
}

function viaPrototype(x) {
  const c = {
    entries: x.entries.map((e) => ({ id: e.id, g: x.scores[e.id] })),
    votes: x.hall,
    web: x.web,
    phase: "done",
  };
  const state = {
    cats: { foto: c },
    jury: { groups: x.groups.map((g) => ({ id: g.id, name: g.id, share: { foto: g.share } })) },
    mode: x.settings.mode,
    wJ: x.settings.wJ,
    wN: x.settings.wN,
    jReveal: "group",
  };
  return makeCalc(state)(c, true);
}

for (const [label, groupsWanted] of [["én jurygruppe", 1], ["flere jurygrupper", 0]]) {
  test(`samme resultat som prototypen, ${label}, 300 tilfeldige kategorier`, () => {
    let checked = 0;
    for (let seed = 1; checked < 300; seed++) {
      const x = randomCase(seed);
      if (groupsWanted === 1) x.groups = [{ id: "g1", share: 100 }];
      const mine = score(x);
      const theirs = viaPrototype(x);
      const where = `seed ${seed} (${x.settings.mode}, ${x.entries.length} bidrag, ${x.groups.length} grupper)`;
      for (const row of theirs.rows) {
        const m = mine.rows.find((r) => r.id === row.id);
        assert.equal(m.jury, row.JR, `jury ${row.id}, ${where}`);
        assert.equal(m.hall, row.PR, `sal ${row.id}, ${where}`);
        assert.equal(m.web, row.WR, `internett ${row.id}, ${where}`);
        assert.equal(m.total, row.total, `sum ${row.id}, ${where}`);
      }
      assert.deepEqual(mine.rows.map((r) => r.id), theirs.rows.map((r) => r.id), `rekkefølge, ${where}`);
      assert.deepEqual(mine.order.juryReveal, theirs.order, `juryens avsløring, ${where}`);
      assert.deepEqual(mine.order.webReveal, theirs.wOrd, `internett, ${where}`);
      assert.deepEqual(mine.order.hallReveal, theirs.pOrd, `salen, ${where}`);
      for (const g of theirs.act) assert.deepEqual(mine.order.groupReveal[g.id], theirs.gOrd[g.id], `gruppe ${g.id}, ${where}`);
      checked++;
    }
  });
}
