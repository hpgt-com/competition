// HTML som lages på serveren. All tekst fra innstillinger og brukere går gjennom escapeHtml. Malene bruker taggen html``,
// som escaper alle verdier som ikke allerede er laget med html`` (SafeHtml). Ingen HTML settes fra strenger i
// nettleseren (web-security.md).

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

export class SafeHtml {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}

const part = (v) => {
  if (v instanceof SafeHtml) return v.value;
  if (Array.isArray(v)) return v.map(part).join("");
  if (v === false || v === null || v === undefined) return "";
  return escapeHtml(v);
};

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += part(values[i]) + strings[i + 1];
  return new SafeHtml(out);
}

import { arrNav } from "./arr.js";

// Lenkene i toppen av hver side. Siden man er på, får aria-current.
const NAV = [
  ["/", "Konkurransen"],
  ["/delta", "Delta"],
  ["/stem-nett", "Stem"],
  ["/regler", "Regler"],
  ["/personvern", "Personvern"],
];

// Hele siden, med samme oppbygging og stilark som de statiske sidene i public/
// arr: arrangørsidene (Admin og Kåring) får menyen for arrangøren (src/pages/arr.js) i stedet for lenkene i toppen.
// Verdien er antallene i menyen: { pending, groups, delivered }.
// Testløypen i testmiljøet (beslutning 0009): stegene i hele kjeden, fra innsending til publisering, med lenker. Bare
// når ENVIRONMENT er staging, aldri i drift. Virker uten JavaScript (details).
const TOUR = [
  ["/delta", "Send inn et bidrag som deltaker"],
  ["/admin/medlemmer", "Last opp en medlemsliste (valgfritt)"],
  ["/admin/bidrag", "Godkjenn bidraget i Admin"],
  ["/admin/jury", "Sett opp en jurygruppe"],
  ["/admin/innstillinger#aTestPhase", "Bytt testfase til «Juryene vurderer»"],
  ["/jury", "Vurder bidragene som jury"],
  ["/stem-nett", "Stem på nett"],
  ["/admin/innstillinger#aTestPhase", "Bytt testfase til «Kåringen»"],
  ["/skjerm", "Åpne storskjermen i et eget vindu"],
  ["/kontroll", "Kjør kåringen fra Kåring"],
  ["/stem", "Stem i salen med mobilen"],
  ["/admin/publiser", "Publiser resultatene på hpgt.com"],
];
const tourBox = (path) => html`<details class="tour" id="tour" open><summary>Testløype</summary><ol>${TOUR.map(
  ([href, label]) => html`<li${href.split("#")[0] === path ? html` aria-current="step"` : ""}><span>${label}</span><a href="${href}" aria-label="Gå hit: ${label}">Gå hit</a></li>`,
)}</ol><p>Testmiljøet. Alt her er testdata, og ingenting påvirker driftsmiljøet.</p></details>`;

export function page({ title, description = "", body, noindex = false, path = "", bare = false, arr = null, tour = false }) {
  // bare: storskjermen, uten meny og bunntekst
  if (bare) {
    return html`<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} – HPGT</title>
  <meta name="robots" content="noindex">
  <meta name="color-scheme" content="light dark">
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/site.css">
  <link rel="stylesheet" href="/assets/screen.css">
  <link rel="stylesheet" href="/assets/design.css">
</head>
<body>
  <main id="main">
${body}
  </main>
</body>
</html>
`.value;
  }
  return html`<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} – HPGT</title>
  ${description ? html`<meta name="description" content="${description}">` : ""}
  ${noindex ? html`<meta name="robots" content="noindex">` : ""}
  <meta name="color-scheme" content="light dark">
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/site.css">
  <link rel="stylesheet" href="/assets/design.css">
</head>
<body class="${arr ? "arr" : "pub"}">
  <a class="skip" href="#main">Gå til innholdet</a>
  ${arr ? arrNav(path, arr) : html`<nav class="nav" aria-label="Konkurransen"><a class="home" href="/" aria-label="Foto- og videokonkurransen, til forsiden">HPGT</a>${NAV.map(
    ([href, label]) => html`<a href="${href}"${href === path ? html` aria-current="page"` : ""}>${label}</a>`,
  )}</nav>`}
  <main id="main">
${body}
  </main>
  ${tour ? tourBox(path) : ""}
  <footer class="site-footer">
    <a href="/meld-fra${path && path !== "/meld-fra" ? html`?side=${path}` : ""}">Meld fra om feil, forslag eller sikkerhetsproblemer</a>
  </footer>
</body>
</html>
`.value;
}

// Reglene og personvernerklæringen: visningene «Regler» og «Personvernerklæring» i prototypen. Knappene i linjen over
// teksten kopierer eller laster ned teksten som Markdown (public/assets/js/doc.js).
export function docPage({ id, view, title, lead, other, body }) {
  return html`<section class="view on" id="${view}">
 <div class="doc">
  <div class="brand">Harstad Hang- og Paragliderklubb</div><h1 id="${id}Title">${title}</h1>
  <p class="lead">${lead}</p>
  <div class="docbar"><button type="button" class="btn" id="${id}Copy">Kopier som Markdown</button><button type="button" class="btn" id="${id}Dl">Last ned .md</button><a href="${other[0]}" class="btn">${other[1]}</a><span class="msg" id="${id}Msg" role="status"></span></div>
  <div class="docbody" id="${id}Body" data-file="${view === "v-regler" ? "regler" : "personvern"}">${body}</div>
 </div>
</section>
<script type="module" src="/assets/js/doc.js"></script>`;
}
