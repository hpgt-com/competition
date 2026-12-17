// Sidene for deltakerne: innlogging (Google eller lenke på e-post), «Mine bidrag» og innsending. Lages på serveren.
// Innsendingen trenger JavaScript
// for opplasting i deler (public/assets/js/submit.js). Innloggingen med lenke trenger JavaScript for Turnstile.
import { html } from "./html.js";
import { CATEGORIES, formatDate, reelsLength } from "../settings.js";
import { formatBytes } from "../file-rules.js";

export const STATUS_TEXT = {
  uploading: "Ikke ferdig lastet opp",
  pending: "Venter på godkjenning",
  approved: "Godkjent",
  rejected: "Avvist",
  withdrawn: "Trukket tilbake",
};
const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? id;


// Visningen «Deltaker» i prototypen før innlogging (#dLogin). Innloggingen er Google, Microsoft eller lenke på e-post
// (beslutning 0002, 0006 og 0010), ikke passord. Microsoft vises bare når MICROSOFT_CLIENT_ID er satt.
export function renderLogin(s, { sitekey, testToken, msg, next = "", closed = false, google = false, microsoft = false }) {
  const q = next ? html`?neste=${encodeURIComponent(next)}` : "";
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
   <div class="acts">${google ? html`<a class="btn main" id="dGoogle" href="/logg-inn/google${q}">Fortsett med Google</a>` : ""}${microsoft ? html`<a class="btn${google ? "" : " main"}" id="dMicrosoft" href="/logg-inn/microsoft${q}">Fortsett med Microsoft</a>` : ""}<button type="submit" class="btn${google || microsoft ? "" : " main"}" id="dLink">Send innloggingslenke</button></div>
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

// provider: «Google» eller «Microsoft»
export function renderOAuthFailed(provider, reason) {
  const text = reason === "cancelled" ? `Innloggingen med ${provider} ble avbrutt.`
    : reason === "claims" && provider === "Microsoft" ? "Innloggingen med Microsoft gikk ikke, fordi vi ikke fikk en bekreftet e-postadresse fra kontoen. Prøv en annen konto, eller få en lenke på e-post."
    : `Innloggingen med ${provider} gikk ikke. Prøv igjen, eller få en lenke på e-post.`;
  return shell("Logg inn", html`<div class="banner bad" role="alert">${text}</div>
  <p class="stat"><a href="/delta">Tilbake til innloggingen</a>.</p>`);
}

export function renderLoginFailed() {
  return shell("Lenken virker ikke", html`<div class="banner bad" role="alert">Lenken er allerede brukt eller har gått ut.</div>
  <p class="stat"><a href="/delta">Be om en ny lenke</a>.</p>`);
}

// Tekstene i delene av skjemaet, som i prototypen (#dForm, fieldset.dsec)
export const SECTIONS = {
  foto: { help: "Bildet i full oppløsning. Lenke er valgfritt.", link: "Lenke til bildet (valgfritt)", file: "Bildet", accept: "image/*" },
  film: { help: "Liggende 16:9, minst 1080p, 1–3 minutter. Publisert på YouTube, og originalfilen lastes opp.", link: "Lenke til YouTube (https://)", file: "Originalfilen", accept: "video/*" },
  reels: { help: "Stående 9:16, minst 1080p, {lengde}. Publisert på Instagram som samarbeid med @harstadparagliding, og originalfilen lastes opp.", link: "Lenke til Instagram (https://)", file: "Originalfilen", accept: "video/*" },
};

export const fullText = (s, c) => `Du har sendt inn ${s.maxPerCat > 1 ? `${s.maxPerCat} bidrag` : "et bidrag"} i ${c.name.toLowerCase()}. Trekk tilbake et som venter for å sende inn et nytt.`;

// Innlogget deltaker (#dMain i prototypen): status (dHello), skjemaet med én del per kategori (dForm), opplastingen
// (dUp) og «Mine bidrag» (dMine), på samme side. resume er bidraget som skal fortsette opplastingen (bare filen trengs).
const points = (t) => (Math.abs(t - Math.round(t)) < 1e-9 ? String(Math.round(t)) : (Math.round(t * 10) / 10).toLocaleString("nb-NO"));

// Plassen, poengene og juryens begrunnelser etter kåringen (beslutning 0009)
function feedbackBox(f) {
  if (!f) return "";
  return html`<div class="fb"><p><b>${f.place}. plass av ${f.of}</b> · ${points(f.total)} poeng</p>${f.reasons.map((r) => html`<p class="fbw"><span>${r.group}:</span> «${r.text}»</p>`)}</div>`;
}

export function renderMine(s, user, entries, { closed, msg, counts = {}, resume = null, feedback = {} }) {
  const full = (id) => (counts[id] ?? 0) >= s.maxPerCat;
  const resuming = resume ? entries.find((e) => e.id === resume && e.status === "uploading") : null;
  const sections = resuming ? CATEGORIES.filter((c) => c.id === resuming.category) : CATEGORIES;
  return shell("Send inn bidrag", html`<div class="status${closed ? "" : " open"}" id="dHello">Innlogget som <b>${user.name || user.email}</b> (${user.email}) · <a href="/logg-ut" id="dOut">Logg ut</a><br>${closed
    ? "Fristen for innsending har gått ut."
    : html`Frist for innsending: <b>${formatDate(s.deadline)}</b>. Maks ${s.maxPerCat} bidrag per kategori.`}</div>
  ${closed ? (msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : "") : html`<noscript><div class="banner bad">Innsendingen trenger JavaScript for å laste opp store filer i deler.</div></noscript>
  <form class="panel" id="dForm" autocomplete="off" data-max-image-mb="${s.maxImageMB}" data-max-video-mb="${s.maxVideoMB}" data-reels-max-sec="${s.reelsMaxSec}" data-max-per-cat="${s.maxPerCat}"${resuming ? html` data-resume="${resuming.id}" data-resume-size="${resuming.file_size}"` : ""}>
   <p class="stat">${resuming
     ? html`Velg den samme filen igjen for å fortsette opplastingen av «${resuming.title}». Delene som er lastet opp, er lagret.`
     : "Fyll ut én, to eller alle tre kategoriene og send inn samtidig. Tomme kategorier hoppes over."}</p>
   ${sections.map((c) => {
     const t = SECTIONS[c.id];
     const isFull = !resuming && full(c.id);
     return html`<fieldset class="dsec" data-dsec="${c.id}"${isFull ? html` disabled` : ""}><legend>${c.name}</legend>
    <p class="stat">${t.help.replace("{lengde}", reelsLength(s))}</p>
    <p class="stat dfull"${isFull ? "" : html` hidden`}>${isFull ? fullText(s, c) : ""}</p>
    ${resuming ? "" : html`<label class="f">Tittel<input type="text" id="dT-${c.id}" maxlength="80"></label>
    <label class="f">${t.link}<input type="url" id="dUrl-${c.id}" inputmode="url" maxlength="300"></label>`}
    <label class="f">${t.file}<input type="file" id="dFile-${c.id}" accept="${t.accept}"></label>
    <ul id="dInfo-${c.id}" class="finfo" aria-live="polite" hidden></ul>
   </fieldset>`;
   })}
   ${resuming ? "" : html`<label class="inh"><input type="checkbox" id="dC1"><span>Jeg godtar <a href="/regler">reglene</a> og <a href="/personvern">personvernerklæringen</a>.</span></label>`}
   <div id="dUp" class="upbox" hidden>
    <div class="uphead"><b id="dUpName"></b><span id="dUpPct">0 %</span></div>
    <progress id="dUpBar" max="1000" value="0"></progress>
    <p class="stat" id="dUpTxt"></p>
    <p class="stat" id="dUpNote"></p>
    <div class="acts"><button type="button" class="btn sm" id="dUpPause">Pause</button><button type="button" class="btn sm" id="dUpCancel">Avbryt</button></div>
   </div>
   <button type="submit" class="btn main" id="dSend">${resuming ? "Fortsett opplastingen" : "Send inn"}</button>
   <p class="msg" id="dMsg" role="${msg?.kind === "error" ? "alert" : "status"}">${msg?.text ?? ""}</p>
  </form>`}
  <div class="panel" id="dMinePanel"><h3 aria-level="2">Mine bidrag</h3><div id="dMine">${entries.length
    ? entries.map((e) => html`<div class="it"><span></span><div><h3 aria-level="3">${e.title}</h3><p>${catName(e.category)} · <b>${STATUS_TEXT[e.status]}</b>${e.status === "rejected" && e.reject_reason ? `: ${e.reject_reason}` : ""}</p>${feedbackBox(feedback[e.id])}<p>${e.file_name}, ${formatBytes(e.file_size)}${e.status === "uploading" && !closed ? html` · <a href="/mine?fortsett=${e.id}">Fortsett opplastingen</a>` : ""}</p></div><div class="acts">${["uploading", "pending"].includes(e.status)
      ? html`<form method="post" action="/mine/${e.id}/trekk"><button type="submit" class="btn sm">Trekk tilbake</button></form>` : ""}</div></div>`)
    : html`<p class="n">Du har ikke sendt inn noe ennå.</p>`}</div></div>
  <form method="post" action="/logg-ut" id="dOutForm" hidden></form>
  ${closed ? "" : html`<script type="module" src="/assets/js/submit.js"></script>`}
  <script type="module" src="/assets/js/logout.js"></script>`);
}

// «Logg ut» uten JavaScript (lenken i dHello): bekreft med en knapp, så utloggingen er en POST
export function renderLogout() {
  return shell("Logg ut", html`<form method="post" action="/logg-ut" class="panel" id="dConfirm">
   <p class="stat">Trykk på knappen for å logge ut.</p>
   <div class="acts"><button type="submit" class="btn main">Logg ut</button></div>
  </form>`);
}
