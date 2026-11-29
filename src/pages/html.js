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

// Lenkene i toppen av hver side. Siden man er på, får aria-current.
const NAV = [
  ["/", "Konkurransen"],
  ["/delta", "Delta"],
  ["/stem-nett", "Stem"],
  ["/regler", "Regler"],
  ["/personvern", "Personvern"],
];

// Hele siden, med samme oppbygging og stilark som de statiske sidene i public/
export function page({ title, description = "", body, noindex = false, path = "", bare = false }) {
  // bare: storskjermen, uten meny og bunntekst
  if (bare) {
    return html`<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} – HPGT</title>
  <meta name="robots" content="noindex">
  <meta name="color-scheme" content="dark">
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/site.css">
  <link rel="stylesheet" href="/assets/screen.css">
</head>
<body class="screen-body">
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
</head>
<body>
  <a class="skip" href="#main">Gå til innholdet</a>
  <header class="site-header">
    <p class="site-name"><a href="https://hpgt.com/">Harstad Hang- og Paragliderklubb</a></p>
    <nav aria-label="Konkurransen"><ul class="site-nav">${NAV.map(
      ([href, label]) => html`<li><a href="${href}"${href === path ? html` aria-current="page"` : ""}>${label}</a></li>`,
    )}</ul></nav>
  </header>
  <main id="main">
${body}
  </main>
  <footer class="site-footer">
    <p><a href="/meld-fra${path && path !== "/meld-fra" ? html`?side=${path}` : ""}">Meld fra om feil, forslag eller sikkerhetsproblemer</a></p>
  </footer>
</body>
</html>
`.value;
}
