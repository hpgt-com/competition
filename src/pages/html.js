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

// Lenkene i toppen av sidene for publikum og deltakerne, som i den klikkbare prototypen (reference/design-2027). Siden
// man er på, får aria-current. Knappen til høyre er «Logg inn» eller «Logg ut».
const NAV = [
  ["/mine", "Mine bidrag"],
  ["/stem-nett", "Stem"],
  ["/#resultater", "Resultater"],
];
const HOME_NAV = [
  ["/#slik", "Slik fungerer det"],
  ["/regler", "Regler"],
  ["/stem-nett", "Stem"],
  ["/#resultater", "Resultater"],
];

const topBar = (path, loggedIn) => {
  const home = path === "/";
  return html`<div class="wrap"><header class="top ptop${home ? " home-top" : ""}"><a class="logo" href="/"><span>HPGT</span><span>${home ? "Foto- og videokonkurransen" : "Konkurransen"}</span></a><nav class="nv" aria-label="Konkurransen">${(home ? HOME_NAV : NAV).map(
    ([href, label]) => html`<a href="${href}"${href === path || (href === "/mine" && path === "/delta") ? html` aria-current="page"` : ""}>${label}</a>`,
  )}</nav>${loggedIn ? html`<a class="btn" href="/logg-ut" id="topOut">Logg ut</a>` : html`<a class="btn" href="/delta">Logg inn</a>`}</header></div>`;
};

const footer = (path) => html`<div class="wrap"><footer class="foot"><span>Harstad Hang- og Paragliderklubb</span>${[["/regler", "Regler"], ["/personvern", "Personvern"]].map(([h, t]) => html`<a href="${h}"${h === path ? html` aria-current="page"` : ""}>${t}</a>`)}<a href="/meld-fra${path && path !== "/meld-fra" ? html`?side=${path}` : ""}">Meld fra om feil</a><a href="https://hpgt.com/">hpgt.com</a></footer></div>`;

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
// Lukket viser den bare steget for siden du er på (eller det første), som den lille boksen i prototypen; «Vis alle» åpner listen.
const tourBox = (path) => {
  const i = Math.max(0, TOUR.findIndex(([href]) => href.split("#")[0] === path));
  return html`<details class="tour" id="tour"><summary><span class="tsum"><b>Testløype · ${String(TOUR.length)} steg</b><small>${String(i + 1)}. ${TOUR[i][1]}</small></span></summary><ol>${TOUR.map(
  ([href, label]) => html`<li${href.split("#")[0] === path ? html` aria-current="step"` : ""}><span>${label}</span><a href="${href}" aria-label="Gå hit: ${label}">Gå hit</a></li>`,
)}</ol><p>Testmiljøet. Alt her er testdata, og ingenting påvirker driftsmiljøet.</p></details>`;
};

export function page({ title, description = "", body, noindex = false, path = "", bare = false, arr = null, tour = false, loggedIn = false, plain = false }) {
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
  <link rel="stylesheet" href="/assets/d27.css">
  <link rel="stylesheet" href="/assets/design.css">
</head>
<body class="${arr ? "adm-body" : "pub"}">
  <a class="skip" href="#main">Gå til innholdet</a>
  ${arr
    ? html`<div class="d27"><div class="adm">${arrNav(path, arr)}
  <main id="main" class="amain">
${body}
  <footer class="afoot">
    <a href="/meld-fra${path && path !== "/meld-fra" ? html`?side=${path}` : ""}">Meld fra om feil, forslag eller sikkerhetsproblemer</a>
  </footer>
  </main></div></div>`
    : plain
    // plain: fjernkontrollen for konferansieren på mobilen, uten lenkene for publikum, som i reference/prototype.html
    ? html`<main id="main">
${body}
  </main>`
    : html`<div class="d27"><div class="dk">
  ${topBar(path, loggedIn)}
  <main id="main">
${body}
  </main>
  ${footer(path)}
  ${loggedIn ? html`<form method="post" action="/logg-ut" id="topOutForm" hidden></form><script type="module" src="/assets/js/logout.js"></script>` : ""}
  </div></div>`}
  ${tour ? tourBox(path) : ""}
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
