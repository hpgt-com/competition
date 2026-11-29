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

const message = (msg) => (msg ? html`<p class="notice ${msg.kind}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : "");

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

export function renderLinkSent(email) {
  return html`
    <h1>Sjekk e-posten</h1>
    <p class="notice ok" role="status">Hvis adressen er riktig, har vi sendt en innloggingslenke til ${email}. Lenken virker én gang
      og i 30 minutter.</p>
    <p>Fikk du ingen e-post? Sjekk søppelpost, eller <a href="/delta">prøv igjen</a>.</p>
  `;
}

export function renderConfirmLogin(token, next) {
  return html`
    <h1>Logg inn</h1>
    <p>Trykk på knappen for å logge inn.</p>
    <form method="post" action="/logg-inn" class="form">
      <input type="hidden" name="t" value="${token}">
      <input type="hidden" name="neste" value="${next}">
      <button type="submit">Logg inn</button>
    </form>
  `;
}

export function renderGoogleFailed(reason) {
  const text = reason === "cancelled" ? "Innloggingen med Google ble avbrutt." : "Innloggingen med Google gikk ikke. Prøv igjen, eller få en lenke på e-post.";
  return html`
    <h1>Logg inn</h1>
    <p class="notice error" role="alert">${text}</p>
    <p><a href="/delta">Tilbake til innloggingen</a>.</p>
  `;
}

export function renderLoginFailed() {
  return html`
    <h1>Lenken virker ikke</h1>
    <p class="notice error" role="alert">Lenken er allerede brukt eller har gått ut.</p>
    <p><a href="/delta">Be om en ny lenke</a>.</p>
  `;
}

export function renderMine(s, user, entries, { closed, msg }) {
  return html`
    <h1>Mine bidrag</h1>
    ${message(msg)}
    <p>Innlogget som ${user.name || user.email} (${user.email}).</p>
    ${closed
      ? html`<p>Fristen for innsending gikk ut ${formatDate(s.deadline)}.</p>`
      : html`<p>Frist for innsending: <strong>${formatDate(s.deadline)}</strong>. Maks ${s.maxPerCat} bidrag per kategori.</p>
        <p><a class="button" href="/send-inn">Send inn et bidrag</a></p>`}
    ${entries.length
      ? html`<ul class="entries">${entries.map(
          (e) => html`<li>
            <h2>${e.title}</h2>
            <p>${catName(e.category)} · ${e.file_name}, ${formatBytes(e.file_size)} · <strong>${STATUS_TEXT[e.status]}</strong></p>
            ${e.status === "rejected" && e.reject_reason ? html`<p>Begrunnelse: ${e.reject_reason}</p>` : ""}
            ${e.status === "uploading" && !closed ? html`<p><a href="/send-inn?fortsett=${e.id}">Fortsett opplastingen</a></p>` : ""}
            ${["uploading", "pending"].includes(e.status)
              ? html`<form method="post" action="/mine/${e.id}/trekk"><button type="submit" class="secondary">Trekk tilbake</button></form>`
              : ""}
          </li>`,
        )}</ul>`
      : html`<p>Du har ikke sendt inn noen bidrag ennå.</p>`}
    <form method="post" action="/logg-ut"><button type="submit" class="secondary">Logg ut</button></form>
  `;
}

export function renderSubmit(s, { closed, counts, resume }) {
  if (closed) {
    return html`<h1>Send inn bidrag</h1><p class="notice error" role="alert">Fristen for innsending gikk ut ${formatDate(s.deadline)}.</p>
      <p><a href="/mine">Til mine bidrag</a></p>`;
  }
  const full = (id) => (counts[id] ?? 0) >= s.maxPerCat;
  return html`
    <h1>Send inn bidrag</h1>
    <p>Les <a href="/regler">reglene</a> før du sender inn. Videofiler kan være opptil ${formatBytes(s.maxVideoMB * 1e6)} og bilder
      opptil ${formatBytes(s.maxImageMB * 1e6)}. Store filer lastes opp i deler og fortsetter der de stoppet hvis nettet
      faller ut.</p>
    <noscript><p class="notice error">Innsendingen trenger JavaScript for å laste opp store filer i deler.</p></noscript>
    <form id="submit-form" class="form" data-max-image-mb="${s.maxImageMB}" data-max-video-mb="${s.maxVideoMB}" data-resume="${resume ?? ""}">
      <fieldset>
        <legend>Kategori</legend>
        ${CATEGORIES.map(
          (c) => html`<label class="choice"><input type="radio" name="category" value="${c.id}" required${full(c.id) ? html` disabled` : ""}>
            ${c.name} <span class="hint">(${c.format}${full(c.id) ? `, du har allerede ${s.maxPerCat}` : ""})</span></label>`,
        )}
      </fieldset>
      <label for="title">Tittel</label>
      <input id="title" name="title" maxlength="120" required>
      <label for="description">Kort beskrivelse <span class="hint">(valgfri: sted, hvem som er med)</span></label>
      <textarea id="description" name="description" maxlength="1000" rows="3"></textarea>
      <label for="url">Lenke til YouTube eller Instagram <span class="hint">(film og reels, kan legges til senere)</span></label>
      <input id="url" name="url" type="url" inputmode="url" maxlength="300" placeholder="https://">
      <label for="file">Fil</label>
      <input id="file" name="file" type="file" accept="image/*,video/*" required>
      <ul id="file-check" class="checks" aria-live="polite"></ul>
      <label class="choice"><input type="checkbox" name="consent" required> Jeg har lest og godtar <a href="/regler">reglene</a>
        og <a href="/personvern">personvernerklæringen</a>.</label>
      <button type="submit" id="submit-button">Send inn</button>
    </form>
    <section id="progress" hidden aria-live="polite">
      <h2>Opplasting</h2>
      <progress id="progress-bar" max="100" value="0"></progress>
      <p id="progress-text"></p>
      <p><button type="button" id="pause-button" class="secondary">Pause</button></p>
    </section>
    <script type="module" src="/assets/js/submit.js"></script>
  `;
}
