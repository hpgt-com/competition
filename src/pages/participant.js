// Sidene for deltakerne: innlogging (Google eller lenke på e-post), «Mine bidrag» og innsending. Lages på serveren.
// Innsendingen trenger JavaScript
// for opplasting i deler (public/assets/js/submit.js). Innloggingen med lenke trenger JavaScript for Turnstile.
import { html } from "./html.js";
import { CATEGORIES, formatDate } from "../settings.js";
import { formatBytes } from "../file-rules.js";

export const STATUS_TEXT = {
  uploading: "Ikke ferdig lastet opp",
  pending: "Venter på godkjenning",
  approved: "Godkjent",
  rejected: "Avvist",
  withdrawn: "Trukket tilbake",
};
const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? id;


// Visningen «Deltaker» i prototypen før innlogging (#dLogin). Innloggingen er Google eller lenke på e-post (beslutning
// 0002 og 0006), ikke passord.
export function renderLogin(s, { sitekey, testToken, msg, next = "", closed = false, google = false }) {
  return html`<section class="view on" id="v-deltaker">
 <div class="vote">
  <div class="brand">Harstad Hang- og Paragliderklubb</div>
  <h1 id="dTitle">Send inn bidrag</h1>
  <form id="dLogin" class="panel" method="post" action="/logg-inn/epost">
   <p class="stat">Logg inn for å sende inn og følge bidragene dine. ${closed ? html`Fristen gikk ut ${formatDate(s.deadline)}, men du kan fortsatt se bidragene dine.` : html`Fristen er ${formatDate(s.deadline)}.`}</p>
   <label class="f">Navn<input type="text" id="dName" name="name" maxlength="100" autocomplete="name" required></label>
   <label class="f">E-post<input type="email" id="dEmail" name="email" maxlength="254" autocomplete="email" required></label>
   <div class="hp" aria-hidden="true"><label for="website">Nettside</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
   <input type="hidden" name="neste" value="${next}">
   ${testToken
     ? html`<input type="hidden" name="cf-turnstile-response" value="${testToken}">`
     : html`<div class="cf-turnstile" data-sitekey="${sitekey}" data-action="login" data-language="nb"></div>
       <noscript><p class="msg">Innloggingen med lenke trenger JavaScript for å skille mennesker fra roboter.</p></noscript>`}
   <div class="acts">${google ? html`<a class="btn main" id="dGoogle" href="/logg-inn/google${next ? html`?neste=${encodeURIComponent(next)}` : ""}">Fortsett med Google</a>` : ""}<button type="submit" class="btn${google ? "" : " main"}" id="dLink">Send innloggingslenke</button></div>
   <p class="msg" id="dLoginMsg" role="${msg?.kind === "error" ? "alert" : "status"}">${msg?.text ?? ""}</p>
  </form>
 </div>
</section>
${testToken ? "" : html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`}`;
}

// Sidene rundt innloggingen, i samme ramme som «Deltaker» i prototypen
const shell = (title, body) => html`<section class="view on" id="v-deltaker">
 <div class="vote">
  <div class="brand">Harstad Hang- og Paragliderklubb</div>
  <h1 id="dTitle">${title}</h1>
  ${body}
 </div>
</section>`;

export function renderLinkSent(email) {
  return shell("Sjekk e-posten", html`<div class="status open" role="status">Hvis adressen er riktig, har vi sendt en innloggingslenke til <b>${email}</b>. Lenken virker én gang og i 30 minutter.</div>
  <p class="stat">Fikk du ingen e-post? Sjekk søppelpost, eller <a href="/delta">prøv igjen</a>.</p>`);
}

export function renderConfirmLogin(token, next) {
  return shell("Logg inn", html`<form method="post" action="/logg-inn" class="panel" id="dConfirm">
   <p class="stat">Trykk på knappen for å logge inn.</p>
   <input type="hidden" name="t" value="${token}">
   <input type="hidden" name="neste" value="${next}">
   <div class="acts"><button type="submit" class="btn main">Logg inn</button></div>
  </form>`);
}

export function renderGoogleFailed(reason) {
  const text = reason === "cancelled" ? "Innloggingen med Google ble avbrutt." : "Innloggingen med Google gikk ikke. Prøv igjen, eller få en lenke på e-post.";
  return shell("Logg inn", html`<div class="banner bad" role="alert">${text}</div>
  <p class="stat"><a href="/delta">Tilbake til innloggingen</a>.</p>`);
}

export function renderLoginFailed() {
  return shell("Lenken virker ikke", html`<div class="banner bad" role="alert">Lenken er allerede brukt eller har gått ut.</div>
  <p class="stat"><a href="/delta">Be om en ny lenke</a>.</p>`);
}

// Innlogget deltaker: status (dHello), knappen for nytt bidrag og «Mine bidrag» (dMine) som i prototypen
export function renderMine(s, user, entries, { closed, msg }) {
  return shell("Send inn bidrag", html`<div class="status${closed ? "" : " open"}" id="dHello">Innlogget som <b>${user.name || user.email}</b> (${user.email})<br>${closed
    ? "Fristen for innsending har gått ut."
    : html`Frist for innsending: <b>${formatDate(s.deadline)}</b>. Maks ${s.maxPerCat} bidrag per kategori.`}</div>
  ${msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
  ${closed ? "" : html`<div class="acts"><a class="btn main" href="/send-inn">Send inn et bidrag</a></div>`}
  <div class="panel" id="dMinePanel"><h3 aria-level="2">Mine bidrag</h3><div id="dMine">${entries.length
    ? entries.map((e) => html`<div class="it"><span></span><div><h3 aria-level="3">${e.title}</h3><p>${catName(e.category)} · <b>${STATUS_TEXT[e.status]}</b>${e.status === "rejected" && e.reject_reason ? `: ${e.reject_reason}` : ""}</p><p>${e.file_name}, ${formatBytes(e.file_size)}${e.status === "uploading" && !closed ? html` · <a href="/send-inn?fortsett=${e.id}">Fortsett opplastingen</a>` : ""}</p></div><div class="acts">${["uploading", "pending"].includes(e.status)
      ? html`<form method="post" action="/mine/${e.id}/trekk"><button type="submit" class="btn sm">Trekk tilbake</button></form>` : ""}</div></div>`)
    : html`<p class="n">Du har ikke sendt inn noe ennå.</p>`}</div></div>
  <form method="post" action="/logg-ut" class="acts"><button type="submit" class="btn sm">Logg ut</button></form>`);
}

// Skjemaet «Nytt bidrag» (dForm) og opplastingen (dUp) som i prototypen
export function renderSubmit(s, { closed, counts, resume }) {
  if (closed) {
    return shell("Send inn bidrag", html`<div class="banner bad" role="alert">Fristen for innsending gikk ut ${formatDate(s.deadline)}.</div>
    <p class="stat"><a href="/mine">Til mine bidrag</a></p>`);
  }
  const full = (id) => (counts[id] ?? 0) >= s.maxPerCat;
  return shell("Send inn bidrag", html`<noscript><div class="banner bad">Innsendingen trenger JavaScript for å laste opp store filer i deler.</div></noscript>
  <form id="submit-form" class="panel dform" data-max-image-mb="${s.maxImageMB}" data-max-video-mb="${s.maxVideoMB}" data-resume="${resume ?? ""}">
   <h3 aria-level="2">Nytt bidrag</h3>
   <fieldset class="cats"><legend class="stat">Kategori</legend>
    ${CATEGORIES.map((c) => html`<label class="inh"><input type="radio" name="category" value="${c.id}" required${full(c.id) ? html` disabled` : ""}><span>${c.name} (${c.format}${full(c.id) ? `, du har allerede ${s.maxPerCat}` : ""})</span></label>`)}
   </fieldset>
   <label class="f">Tittel<input type="text" id="title" name="title" maxlength="120" required></label>
   <label class="f">Kort beskrivelse (valgfri: sted, hvem som er med)<textarea id="description" name="description" maxlength="1000" rows="3"></textarea></label>
   <label class="f">Lenke til YouTube eller Instagram (https://), valgfritt for foto<input id="url" name="url" type="url" inputmode="url" maxlength="300" placeholder="https://"></label>
   <label class="f" id="dFileL">Fil<input id="file" name="file" type="file" accept="image/*,video/*" required></label>
   <ul id="file-check" class="finfo" aria-live="polite" hidden></ul>
   <label class="inh"><input type="checkbox" name="consent" required><span>Jeg har lest og godtar <a href="/regler">reglene</a> og <a href="/personvern">personvernerklæringen</a>.</span></label>
   <button type="submit" class="btn main" id="submit-button">Send inn</button>
  </form>
  <div id="progress" class="upbox" hidden aria-live="polite">
   <div class="uphead"><b id="progress-name"></b><span id="progress-pct">0 %</span></div>
   <progress id="progress-bar" max="100" value="0"></progress>
   <p class="stat" id="progress-text"></p>
   <div class="acts"><button type="button" id="pause-button" class="btn sm">Pause</button></div>
  </div>
  <p class="stat"><a href="/mine">Til mine bidrag</a> · Videofiler kan være opptil ${formatBytes(s.maxVideoMB * 1e6)} og bilder opptil ${formatBytes(s.maxImageMB * 1e6)}. Store filer lastes opp i deler og fortsetter der de stoppet hvis nettet faller ut.</p>
  <script type="module" src="/assets/js/submit.js"></script>`);
}
