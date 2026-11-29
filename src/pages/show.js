// Sidene for kåringen. Storskjermen, kontrollen og fjernkontrollen ligger bak Access og fylles av skript fra egen side
// (public/assets/js/) med oppdateringer over WebSocket. Stemmesiden for salen virker også uten JavaScript.
import { html } from "./html.js";

const KIND = { foto: "foto", film: "film", reels: "reels" };
const mmss = (ms) => {
  const t = Math.ceil(ms / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
export const linkInfo = (url) => {
  if (!/^https:\/\//i.test(url ?? "")) return null;
  const h = url.toLowerCase();
  return { url, label: /youtu\.?be/.test(h) ? "YouTube" : /instagram\.com/.test(h) ? "Instagram" : "Bilde/lenke" };
};
// Lenken under tittelen på kortene, som linkHTML i prototypen
export const linkHtml = (url) => {
  const l = linkInfo(url);
  return l ? html`<a href="${l.url}" target="_blank" rel="noopener noreferrer">${l.label === "Bilde/lenke" ? "Åpne bildet" : `Se på ${l.label}`} ↗</a>` : "Ingen lenke ennå";
};

// Statusteksten i salen, som renderVote i prototypen (modus «sal»)
export function hallStatus({ phase, open, closeAt, codeOk }, now = Date.now()) {
  const closed = phase === "open" && !!closeAt && now >= closeAt;
  const needCode = !codeOk && phase === "open";
  if (closed) return { ok: false, text: "Stemmingen er stengt. Følg med på storskjermen!" };
  if (phase === "open" && closeAt && codeOk) return { ok: true, text: `Stemmingen stenger om ${mmss(closeAt - now)}. Én stemme per kategori, og du kan endre den til nedtellingen er ferdig.` };
  if (needCode) return { ok: false, needCode, text: "Stemmingen er åpen. Skriv inn koden fra storskjermen for å stemme." };
  if (open && codeOk) return { ok: true, text: "Stemmingen er åpen. Én stemme per kategori, og du kan endre den helt til stemmingen stenger." };
  if (phase === "ready") return { ok: false, text: "Stemmingen i salen åpner når bidragene i denne kategorien er vist på storskjermen." };
  return { ok: false, text: "Stemmingen er stengt. Følg med på storskjermen!" };
}

// Visningen «Stem (mobil)» i prototypen, modus «Jeg er i salen». Alle kortene ligger i ett skjema, og knappen på
// kortet sender bidraget. Turnstile vises mens stemmingen er åpen: serveren sjekker tokenet bare første gang en mobil
// stemmer, men widgeten fornyer klareringen (forhåndsklarering), så brannmurregelen for stemmer ikke stopper en mobil
// som endrer stemmen etter at klareringen har gått ut (docs/competition.md i hpgt-com/operations).
export function renderVote({ year, cat, categories, state, entries, code, sitekey, testToken, chosen, msg, now = Date.now() }) {
  const st = hallStatus(state, now);
  const kind = KIND[cat];
  return html`<section class="view on" id="v-stem" data-cat="${cat}" data-open="${state.open ? "1" : "0"}">
 <div class="vote">
  <div class="brand">Harstad Hang- og Paragliderklubb</div>
  <h1 id="vTitle">Kåring ${year}</h1>
  <nav class="seg" id="vMode" aria-label="Hvor du stemmer"><a class="on" href="/stem" aria-current="page">Jeg er i salen</a><a href="/stem-nett">Jeg stemmer på nett</a></nav>
  <nav class="seg" id="vTabs" aria-label="Kategorier">${categories.map((k) => html`<a${k.id === cat ? html` class="on" aria-current="page"` : ""} href="/stem?kat=${k.id}">${k.name}</a>`)}</nav>
  <div class="status${st.ok ? " open" : ""}" id="vStatus" role="status">${st.text}</div>
  ${msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
  ${st.needCode ? html`<form class="panel codeform" id="vCodeForm" method="get" action="/stem" autocomplete="off">
   <label class="f" for="vCode">Skriv inn koden som står på storskjermen</label>
   <input type="text" id="vCode" name="k" inputmode="numeric" maxlength="7" placeholder="123 456" pattern="[0-9 ]{6,7}" required>
   <input type="hidden" name="kat" value="${cat}">
   <button type="submit" class="btn main">Fortsett</button>
  </form>` : ""}
  <form class="cards" id="vCards" method="post" action="/stem">
   <input type="hidden" name="code" value="${code}">
   ${entries.length ? entries.map((e) => {
     const sel = chosen === e.id;
     return html`<div class="card${sel ? " sel" : ""}"><span class="art ${kind}">${e.image ? html`<img src="/stem-nett/bilde/${e.id}" alt="">` : ""}</span><div><h3>${e.title}</h3><p>${e.by} · ${linkHtml(e.url)}</p><button type="submit" class="btn" name="entry" value="${e.id}"${st.ok ? "" : " disabled"}>${sel ? "Din stemme ✓" : "Stem på dette"}</button></div></div>`;
   }) : html`<p class="n">Ingen bidrag i denne kategorien ennå.</p>`}
   ${st.ok ? (testToken ? html`<input type="hidden" name="cf-turnstile-response" value="${testToken}">`
     : html`<div class="cf-turnstile" data-sitekey="${sitekey}" data-action="vote" data-language="nb"></div>`) : ""}
  </form>
 </div>
</section>
${st.ok && !testToken ? html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ""}
<script type="module" src="/assets/js/vote.js"></script>`;
}

export function renderScreen() {
  return html`
    <div id="screen" class="screen" data-state="loading" aria-live="polite">
      <section id="s-pause" class="s-pause" hidden><p class="s-brand">Harstad Hang- og Paragliderklubb</p><p>Foto- og videokonkurransen</p></section>
      <section id="s-join" class="s-join" hidden>
        <h1>Stem nå!</h1>
        <img id="s-qr" alt="QR-kode til stemmesiden" width="360" height="360">
        <p class="s-url" id="s-url"></p>
        <p class="s-code">Kode: <strong id="s-code"></strong></p>
        <p id="s-count" class="s-count"></p>
      </section>
      <header class="s-head"><h1 id="s-cat"></h1><p id="s-sub"></p><p id="s-countdown" class="s-countdown" hidden></p></header>
      <section id="s-present" class="s-present" hidden><div id="s-media" class="s-media"></div><h2 id="s-title"></h2><p id="s-by"></p></section>
      <section id="s-reason" class="s-reason" hidden><p class="s-reason-title" id="s-reason-title"></p><div id="s-reason-texts"></div></section>
      <table id="s-board" class="s-board" hidden>
        <thead><tr><th scope="col">Bidrag</th><th scope="col" class="n">Jury</th><th scope="col" class="n">Internett</th><th scope="col" class="n">Salen</th><th scope="col" class="n">Sum</th></tr></thead>
        <tbody></tbody>
      </table>
      <section id="s-podium" class="s-podium" hidden></section>
      <p id="s-status" class="s-status"></p>
    </div>
    <script type="module" src="/assets/js/screen.js"></script>
  `;
}

export function renderControl() {
  return html`
    <h1>Kontroll</h1>
    <p id="c-conn" class="notice">Kobler til …</p>
    <nav aria-label="Kategorier"><ul class="tabs" id="c-cats"></ul></nav>
    <p id="c-status"></p>
    <p class="c-main"><button type="button" id="c-next" class="big">Neste</button>
      <button type="button" id="c-undo" class="secondary">Angre</button>
      <button type="button" id="c-pause" class="secondary">Pause</button>
      <button type="button" id="c-join" class="secondary">Vis QR-kode</button></p>
    <p id="c-msg" role="status"></p>
    <h2>Stemming i salen</h2>
    <p><button type="button" id="c-prepare" class="secondary">Klargjør kategorien</button>
      <button type="button" id="c-open">Åpne stemmingen</button>
      <button type="button" class="secondary" data-countdown="30">Steng om 30 s</button>
      <button type="button" class="secondary" data-countdown="60">Steng om 60 s</button>
      <button type="button" class="secondary" id="c-newcode">Ny kode</button></p>
    <h2>Klar for visning</h2>
    <p id="c-ready">Storskjermen har ikke meldt fra ennå.</p>
    <h2>Tavla nå</h2>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Tavla"><table id="c-board">
      <thead><tr><th scope="col">Bidrag</th><th scope="col" class="n">Jury</th><th scope="col" class="n">Internett</th><th scope="col" class="n">Salen</th><th scope="col" class="n">Sum</th></tr></thead>
      <tbody></tbody></table></div>
    <h2>Stemmer for hånd</h2>
    <p>Hvis stemmingen på mobil svikter: tell med håndsopprekning og legg inn tallene før avsløringen. Det logges.</p>
    <form id="c-manual" class="form"><div id="c-manual-rows"></div><button type="submit" class="secondary">Lagre stemmene</button></form>
    <p class="hint">Tastatur og klikker: pil høyre, mellomrom eller Page Down for neste, pil venstre eller Page Up for å angre, B for pause.</p>
    <script type="module" src="/assets/js/control.js"></script>
  `;
}

// Visningen «Fjernkontroll» i prototypen. public/assets/js/remote.js fyller den over WebSocket.
export function renderRemote() {
  return html`<section class="view on" id="v-fjern">
 <div class="remote">
  <div><div class="brand">For konferansier på mobilen</div><h1>Fjernkontroll</h1></div>
  <div class="seg" id="rTabs"><button type="button" data-cat="foto">Foto</button><button type="button" data-cat="film">Film</button><button type="button" data-cat="reels">Reels</button></div>
  <div class="rnow"><span class="k">På skjermen nå</span><span class="v" id="rNow">Kobler til …</span><span class="k">Neste trykk</span><span class="v" id="rNextTxt"></span></div>
  <div class="rbig"><button type="button" id="rPrev" disabled>Angre</button><button type="button" id="rNext" disabled>Neste</button></div>
  <div class="rquick"><button type="button" id="rQr">Stor QR</button><button type="button" id="rPause">Pause</button><button type="button" id="rAll">Alle vinnere</button></div>
  <div class="acts"><button type="button" class="btn" id="rOpen" hidden>Åpne stemmingen</button><button type="button" class="btn" id="rCount" hidden>Steng stemmingen om 60 s</button></div>
  <p class="rstat" id="rStat"></p>
  <p class="msg" id="rMsg" role="status"></p>
  <p class="n">Telefonen styrer storskjermen over nettet. Presentasjonspekere virker på PC-en ved storskjermen: Page Down og → er Neste, Page Up og ← er Forrige/Angre, B eller punktum gir pauseskjerm.</p>
 </div>
</section>
<script type="module" src="/assets/js/remote.js"></script>`;
}
