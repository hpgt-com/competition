// Konkurransesiden for hpgt-web (src/publish.js): innhold, escaping, og at avsnitt og felt appen ikke eier, blir stående
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPage, parsePage, imageName, pagePath, mediaDir } from "../src/publish.js";
import { DEFAULT_SETTINGS, mergeSettings } from "../src/settings.js";

const settings = mergeSettings({ prizes: { foto: ["Gavekort 1 000 kr", "", ""] } });
const data = {
  settings,
  include: { winners: true, scores: true, jury: true, images: true, videos: true, rules: true },
  categories: {
    foto: { rows: [{ title: "Lys", by: "Anna", jury: 72, web: 12, hall: 36, total: 120 }, { title: "Fjell", by: "Bjørn", jury: 60, web: 10, hall: 30, total: 100 }] },
    film: { rows: [{ title: "Flyfilm", by: "Kari", jury: 72, web: 0, hall: 36, total: 108 }] },
    reels: { rows: [] },
  },
  photos: [{ title: "Lys", by: "Anna", file: "lys-anna.jpg" }, { title: "Fjell", by: "Bjørn", file: "fjell-bjorn.jpg" }],
  videos: [{ title: "Flyfilm", by: "Kari", url: "https://youtu.be/abc", category: "film" }, { title: "X", by: "Y", url: "javascript:alert(1)" }],
  groups: [{ name: "Harstad Fotoklubb", members: ["Anne", "Ole"] }],
  today: "2027-11-28",
};

test("ny side i formatet til hpgt-web", () => {
  const md = buildPage(null, data);
  assert.match(md, /^---\ntitle: "Foto- og videokonkurransen 2027"\n/);
  assert.match(md, /\nyear: 2027\n/);
  assert.match(md, /\nwinnerPhoto: "Anna"\n/);
  assert.match(md, /\nwinnerVideo: "Kari"\n/);
  assert.match(md, /\nimage: "\/media\/competitions\/2027\/entries\/lys-anna\.jpg"\n/);
  assert.match(md, /## Vinnere\n\n\| Plass \| Foto \| Film \|\n\|---\|---\|---\|\n\| 1\. \| Anna \| Kari \|/);
  assert.match(md, /1\. \*\*Anna\*\* – Gavekort 1 000 kr/);
  assert.match(md, /\| 1\. \| Lys \(Anna\) \| 72 \| 12 \| 36 \| 120 \|/);
  assert.match(md, /- \[!\[Lys av Anna\]\(\/media\/competitions\/2027\/entries\/lys-anna\.jpg\)\]\(\/media\/competitions\/2027\/entries\/lys-anna\.jpg\) Anna/);
  assert.match(md, /- \[Flyfilm\]\(https:\/\/youtu\.be\/abc\) Kari/);
  assert.doesNotMatch(md, /javascript:/, "bare https-lenker");
  assert.match(md, /- \*\*Harstad Fotoklubb\*\*: Anne, Ole/);
  assert.match(md, /## Regler\n\n1\./);
});

test("tekst fra deltakerne escapes i Markdown", () => {
  const md = buildPage(null, { ...data, photos: [{ title: "[lenke](https://x)", by: "<b>|", file: "a.jpg" }] });
  assert.match(md, /\\\[lenke\\\]\(https:\/\/x\) av \\<b\\>\\\|/);
});

test("avsnitt og felt fra Pages CMS blir stående, appens avsnitt byttes ut der de står", () => {
  const existing = [
    "---", 'title: "Gammel tittel"', 'lead: "Skrevet av redaktøren"', "wp_id: 99", 'winnerPhoto: "Gammel"', "---",
    "Innledning fra redaktøren.", "", "## Vinnere", "", "Gammel tabell", "", "## Sponsorer", "", "- Sponsor A", "",
  ].join("\n");
  const md = buildPage(existing, data);
  assert.match(md, /\nlead: "Skrevet av redaktøren"\n/, "lead fra redaktøren beholdes");
  assert.match(md, /\nwp_id: 99\n/);
  assert.match(md, /title: "Foto- og videokonkurransen 2027"/);
  assert.doesNotMatch(md, /Gammel/);
  assert.match(md, /---\nInnledning fra redaktøren\.\n\n## Vinnere\n\n\| Plass/);
  assert.ok(md.indexOf("## Vinnere") < md.indexOf("## Sponsorer"), "Vinnere står der det stod");
  assert.match(md, /## Sponsorer\n\n- Sponsor A\n\n## Poeng/, "nye avsnitt kommer etter");
});

test("avsnitt som ikke publiseres nå, blir stående som før", () => {
  const existing = "---\nyear: 2027\n---\nIntro\n\n## Regler\n\nRegler fra før.\n";
  const md = buildPage(existing, { ...data, include: { ...data.include, rules: false } });
  assert.match(md, /## Regler\n\nRegler fra før\./);
});

test("filnavn for bilder", () => {
  const taken = new Set();
  assert.equal(imageName("Lys over Hinnøya!", "Kåre Ærlig", taken), "lys-over-hinnoya-kare-aerlig.jpg");
  assert.equal(imageName("Lys over Hinnøya!", "Kåre Ærlig", taken), "lys-over-hinnoya-kare-aerlig-2.jpg");
  assert.equal(imageName("???", "", taken), "bidrag.jpg");
  assert.equal(pagePath(2027), "src/content/pages/konkurranser/2027.md");
  assert.equal(mediaDir(2027), "public/media/competitions/2027/entries");
});

test("siden for 2019 i hpgt-web kan leses", () => {
  let text;
  try {
    text = readFileSync(new URL("./fixtures/hpgt-web-2019.md", import.meta.url), "utf8");
  } catch {
    return;
  }
  const page = parsePage(text);
  assert.deepEqual(page.sections.map((s) => s.heading), ["Vinnere", "Sponsorer", "Innsendte bilder", "Videoer", "Regler"]);
  void DEFAULT_SETTINGS;
});

test("premier med bare mellomrom står ikke", () => {
  const md = buildPage("", {
    settings: { ...DEFAULT_SETTINGS, year: 2027, prizes: { foto: ["Gavekort", " "], film: [" "], reels: [] } },
    include: { winners: true }, categories: { foto: { rows: [{ by: "A" }, { by: "B" }] }, film: { rows: [{ by: "C" }] } },
    photos: [], videos: [], groups: [], today: "2027-11-28",
  });
  assert.match(md, /1\. \*\*A\*\* – Gavekort/);
  assert.doesNotMatch(md, /\*\*B\*\*|\*\*C\*\*/);
});
