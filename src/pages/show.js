// Sidene for kåringen. Storskjermen, kontrollen og fjernkontrollen ligger bak Access og fylles av skript fra egen side
// (public/assets/js/) med oppdateringer over WebSocket. Stemmesiden for salen virker også uten JavaScript.
import { html } from "./html.js";

// Turnstile vises alltid mens stemmingen er åpen: serveren sjekker tokenet bare første gang en mobil stemmer, men
// widgeten fornyer klareringen (forhåndsklarering), så brannmurregelen for stemmer ikke stopper en mobil som endrer
// stemmen etter at klareringen har gått ut (docs/competition.md i hpgt-com/operations).
export function renderVote({ info, code, sitekey, testToken, chosen, msg }) {
  const turnstile = true;
  return html`
    <h1>Stem</h1>
    ${msg ? html`<p class="notice ${msg.kind}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
    <div id="vote-live" data-cat="${info.cat}" data-open="${info.open ? "1" : "0"}">
    ${info.open
      ? html`<form method="post" action="/stem" class="form">
          <label for="code">Kode fra storskjermen</label>
          <input id="code" name="code" inputmode="numeric" autocomplete="off" pattern="[0-9 ]{6,7}" maxlength="7" required value="${code}">
          <fieldset><legend>Velg bidraget du liker best</legend>
            ${info.entries.map((e) => html`<label class="choice"><input type="radio" name="entry" value="${e.id}" required${e.id === chosen ? html` checked` : ""}>
              <span><strong>${e.title}</strong> · ${e.by}</span></label>`)}
          </fieldset>
          ${turnstile ? (testToken ? html`<input type="hidden" name="cf-turnstile-response" value="${testToken}">`
            : html`<div class="cf-turnstile" data-sitekey="${sitekey}" data-action="vote" data-language="nb"></div>`) : ""}
          <button type="submit">${chosen ? "Endre stemmen" : "Stem"}</button>
        </form>
        <p class="hint">Du kan endre stemmen til stemmingen stenger. Én stemme per mobil.</p>`
      : html`<p class="notice">Stemmingen er ikke åpen akkurat nå. Siden oppdateres når den åpner.</p>
        <p><a href="/stem">Oppdater</a></p>`}
    </div>
    ${turnstile && info.open && !testToken ? html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ""}
    <script type="module" src="/assets/js/vote.js"></script>
  `;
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

export function renderRemote() {
  return html`
    <h1>Fjernkontroll</h1>
    <p id="c-conn" class="notice">Kobler til …</p>
    <p id="c-status"></p>
    <p class="remote"><button type="button" id="c-next" class="big">Neste</button></p>
    <p class="remote"><button type="button" id="c-undo" class="secondary">Angre</button>
      <button type="button" id="c-pause" class="secondary">Pause</button></p>
    <p id="c-msg" role="status"></p>
    <script type="module" src="/assets/js/control.js"></script>
  `;
}
