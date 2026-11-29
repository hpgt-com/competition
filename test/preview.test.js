// src/preview.js: forhåndsvisningen av konkurransesiden på hpgt.com
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderPreview, headingId } from "../src/preview.js";
import { buildPage } from "../src/publish.js";
import { DEFAULT_SETTINGS } from "../src/settings.js";

const data = (over = {}) => ({
  settings: { ...DEFAULT_SETTINGS, year: 2027 },
  include: { winners: true, scores: true, jury: true, images: true, videos: true, rules: true },
  categories: { foto: { rows: [{ title: "Nordlys <b>", by: "Anna & Co", jury: 1, web: 2, hall: 3, total: 6 }] } },
  photos: [{ id: "id-1", title: "Nordlys <b>", by: "Anna & Co", file: "nordlys-b-anna-co.jpg" }],
  videos: [{ title: "Tur", by: "Bjørn", url: "https://www.youtube.com/watch?v=x", category: "film" }],
  groups: [{ name: "Gruppe 1", members: ["Kari"] }],
  today: "2027-11-28",
  ...over,
});

test("siden har tittel, ingress, tabeller og bilder fra appen", () => {
  const out = String(renderPreview(buildPage("", data()), { "/media/competitions/2027/entries/nordlys-b-anna-co.jpg": "/admin/bidrag/id-1/fil" }));
  assert.match(out, /<h1 class="h1">Foto- og videokonkurransen 2027<\/h1>/);
  assert.match(out, /<p class="lead">Resultatene fra foto- og videokonkurransen 2027/);
  assert.match(out, /<h2 id="vinnere">Vinnere<\/h2>/);
  assert.match(out, /<h2 id="innsendte-bilder">Innsendte bilder<\/h2>\n<ul><li><a href="\/admin\/bidrag\/id-1\/fil"><img src="\/admin\/bidrag\/id-1\/fil"/);
  assert.match(out, /<th scope="col">Plass<\/th>/);
  assert.match(out, /<td>Nordlys &lt;b&gt; \(Anna &amp; Co\)<\/td>/);
  assert.match(out, /<a href="https:\/\/www.youtube.com\/watch\?v=x">Tur<\/a>/);
  assert.match(out, /<ol><li>Bildet eller videoen/);
});

test("all tekst escapes, og lenker går bare til https eller egne stier", () => {
  const md = `---\ntitle: "<script>alert(1)</script>"\n---\nTekst med <img src=x onerror=alert(1)> og [lenke](javascript:alert(1)).\n\n## Sponsorer\n\n- [Klubben](/klubben/)`;
  const out = String(renderPreview(md));
  assert.doesNotMatch(out, /<script|<img src=x|javascript:/);
  assert.match(out, /&lt;script&gt;/);
  assert.match(out, /<a href="#">lenke<\/a>/);
  assert.match(out, /<a href="\/klubben\/">Klubben<\/a>/);
});

test("overskriftene får samme id som i hpgt-web", () => {
  assert.equal(headingId("Innsendte bilder"), "innsendte-bilder");
  assert.equal(headingId("Videoer"), "videoer");
  assert.equal(headingId("Sponsorer 2027!"), "sponsorer-2027");
});
