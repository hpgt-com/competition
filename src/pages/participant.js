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


// Innloggingen, som «Logg inn» i den klikkbare prototypen (reference/design-2027, beslutning 0009): Google, Microsoft
// eller lenke på e-post (beslutning 0002, 0006 og 0010), ikke passord. Microsoft vises bare når MICROSOFT_CLIENT_ID er satt.
export function renderLogin(s, { sitekey, testToken, msg, next = "", closed = false, google = false, microsoft = false }) {
  const q = next ? html`?neste=${encodeURIComponent(next)}` : "";
  const lead = next === "/stem-nett"
    ? "Logg inn for å stemme på nett. Én stemme per kategori."
    : html`Logg inn for å sende inn og følge bidragene dine. ${closed ? html`Fristen gikk ut ${formatDate(s.deadline)}, men du kan fortsatt se bidragene dine.` : html`Fristen er ${formatDate(s.deadline)}.`}`;
  return html`<div class="login" id="v-deltaker">
 <span class="hint brandline">Harstad Hang- og Paragliderklubb</span>
 <h1 id="dTitle">Logg inn</h1>
 <p class="hint lead">${lead}</p>
 <div class="card">
  ${google ? html`<a class="btn main big full" id="dGoogle" href="/logg-inn/google${q}"><img class="idp" src="/assets/idp/google.svg" alt="" width="28" height="28">Fortsett med Google</a>` : ""}
  ${microsoft ? html`<a class="btn big full${google ? "" : " main"}" id="dMicrosoft" href="/logg-inn/microsoft${q}"><img class="idp" src="/assets/idp/microsoft.svg" alt="" width="28" height="28">Fortsett med Microsoft</a>` : ""}
  ${google || microsoft ? html`<div class="or">eller få en lenke på e-post</div>` : ""}
  <form id="dLogin" class="lform" method="post" action="/logg-inn/epost">
   <label class="f">Navn<input type="text" id="dName" name="name" maxlength="100" autocomplete="name" required></label>
   <label class="f">E-post<input type="email" id="dEmail" name="email" maxlength="254" autocomplete="email" required></label>
   <div class="hp" aria-hidden="true"><label for="website">Nettside</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
   <input type="hidden" name="neste" value="${next}">
   ${testToken
     ? html`<input type="hidden" name="cf-turnstile-response" value="${testToken}">`
     : html`<div class="cf-turnstile" data-size="flexible" data-sitekey="${sitekey}" data-action="login" data-language="nb"></div>
       <noscript><p class="msg">Innloggingen med lenke trenger JavaScript for å skille mennesker fra roboter.</p></noscript>`}
   <button type="submit" class="btn full${google || microsoft ? "" : " main"}" id="dLink">Send innloggingslenke</button>
   <p class="msg" id="dLoginMsg" role="${msg?.kind === "error" ? "alert" : "status"}">${msg?.text ?? ""}</p>
  </form>
 </div>
 <p class="hint">Navnet og e-postadressen din brukes bare til å gjennomføre konkurransen. <a href="/personvern">Personvern</a></p>
</div>
${testToken ? "" : html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`}`;
}

// Sidene rundt innloggingen, i samme ramme som «Logg inn»
const shell = (title, body) => html`<div class="login" id="v-deltaker">
 <span class="hint brandline">Harstad Hang- og Paragliderklubb</span>
 <h1 id="dTitle">${title}</h1>
 ${body}
</div>`;

export function renderLinkSent(email) {
  return shell("Sjekk e-posten", html`<div class="card" role="status"><p>Hvis adressen er riktig, har vi sendt en innloggingslenke til <b>${email}</b>. Lenken virker én gang og i 30 minutter.</p></div>
  <p class="hint">Fikk du ingen e-post? Sjekk søppelpost, eller <a href="/delta">prøv igjen</a>.</p>`);
}

export function renderConfirmLogin(token, next) {
  return shell("Logg inn", html`<form method="post" action="/logg-inn" class="card" id="dConfirm">
   <p>Trykk på knappen for å logge inn.</p>
   <input type="hidden" name="t" value="${token}">
   <input type="hidden" name="neste" value="${next}">
   <button type="submit" class="btn main big full">Logg inn</button>
  </form>`);
}

// provider: «Google» eller «Microsoft»
export function renderOAuthFailed(provider, reason) {
  const text = reason === "limit" ? `Det er mange innlogginger med ${provider} fra nettet ditt akkurat nå. Vent noen minutter og prøv igjen, eller få en lenke på e-post.`
    : reason === "cancelled" ? `Innloggingen med ${provider} ble avbrutt.`
    : reason === "claims" && provider === "Microsoft" ? "Innloggingen med Microsoft gikk ikke, fordi vi ikke fikk en bekreftet e-postadresse fra kontoen. Prøv en annen konto, eller få en lenke på e-post."
    : `Innloggingen med ${provider} gikk ikke. Prøv igjen, eller få en lenke på e-post.`;
  return shell("Logg inn", html`<div class="status bad" role="alert">${text}</div>
  <p class="hint"><a href="/delta">Tilbake til innloggingen</a>.</p>`);
}

export function renderLoginFailed() {
  return shell("Lenken virker ikke", html`<div class="status bad" role="alert">Lenken er allerede brukt eller har gått ut.</div>
  <p class="hint"><a href="/delta">Be om en ny lenke</a>.</p>`);
}

// Tekstene i delene av skjemaet, som i prototypen (#dForm, fieldset.dsec)
export const SECTIONS = {
  foto: { help: "Bildet i full oppløsning. Lenke er valgfritt.", link: "Lenke til bildet (valgfritt)", file: "Bildet", accept: "image/*" },
  film: { help: "Liggende 16:9, minst 1080p, 1–3 minutter. Publisert på YouTube. Last opp sluttfilen med lyd, slik den publiseres.", link: "Lenke til YouTube (https://)", file: "Sluttfilen", accept: "video/*" },
  reels: { help: "Stående 9:16, minst 1080p, {lengde}. Publisert på Instagram som samarbeid med @harstadparagliding. Last opp sluttfilen med lyd, slik den publiseres.", link: "Lenke til Instagram (https://)", file: "Sluttfilen", accept: "video/*" },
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

const ICON = {
  foto: html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/></svg>`,
  film: html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/></svg>`,
  reels: html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 9l3 2-3 2z"/></svg>`,
  plus: html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  up: html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>`,
};
const STATUS_CLASS = { uploading: "wait", pending: "wait", approved: "ok", rejected: "bad", withdrawn: "bad" };
const firstName = (user) => (user.name || user.email).split(/\s+/)[0];

// Plassen for ett bidrag i «Mine bidrag»: kategori, tittel, status, resultatet etter kåringen og det som kan gjøres
const entrySlot = (e, closed, feedback) => html`<article class="slot"><span class="th">${ICON[e.category]}</span><div>
  <span class="k">${catName(e.category).toUpperCase()}</span><h3>${e.title}</h3>
  <span class="st ${STATUS_CLASS[e.status]}">${STATUS_TEXT[e.status]}${e.status === "rejected" && e.reject_reason ? `: ${e.reject_reason}` : ""}</span>
  ${feedbackBox(feedback)}
  <p class="hint">${e.file_name}, ${formatBytes(e.file_size)}</p>
  <div class="acts">${e.status === "uploading" && !closed ? html`<a href="/mine?fortsett=${e.id}">Fortsett opplastingen</a>` : ""}${["uploading", "pending"].includes(e.status)
    ? html`<form method="post" action="/mine/${e.id}/trekk" data-twostep><button type="submit" class="link">Trekk tilbake</button></form>` : ""}</div>
 </div></article>`;

// «Mine bidrag» med innsendingen, som i den klikkbare prototypen (beslutning 0009): én plass per kategori til venstre,
// og skjemaet for kategorien man velger til høyre. Skjemaet har én del per kategori (fieldset.dsec), og flere kan være
// åpne samtidig. Opplastingen i deler (public/assets/js/submit.js) er den samme. resume er bidraget som skal fortsette
// opplastingen (bare filen trengs).
export function renderMine(s, user, entries, { closed, msg, counts = {}, resume = null, feedback = {} }) {
  const full = (id) => (counts[id] ?? 0) >= s.maxPerCat;
  const resuming = resume ? entries.find((e) => e.id === resume && e.status === "uploading") : null;
  const sections = resuming ? CATEGORIES.filter((c) => c.id === resuming.category) : CATEGORIES;
  const active = entries.filter((e) => e.status !== "withdrawn");
  const sentCats = CATEGORIES.filter((c) => active.some((e) => e.category === c.id)).length;
  const reqs = (c) => [SECTIONS[c.id].help.replace("{lengde}", reelsLength(s)), `Maks ${c.id === "foto" ? s.maxImageMB : s.maxVideoMB} MB`];
  return html`<div class="wrap phead"><div class="row"><div><span class="hello">Hei, ${firstName(user)} · ${user.email}</span><h1 id="dTitle">Mine bidrag</h1></div>
  <div class="kpis"><span class="kpi teal">${closed ? "Innsendingen" : "Frist"}<b>${closed ? "er stengt" : formatDate(s.deadline)}</b></span><span class="kpi">Sendt inn<b>${sentCats} av ${CATEGORIES.length} kategorier</b></span></div></div></div>
 <div class="wrap" id="v-deltaker">
  <p class="msg dmsg" id="dMsg" tabindex="-1" role="${msg?.kind === "error" ? "alert" : "status"}">${msg?.text ?? ""}</p>
  <script type="module" src="/assets/js/two-step.js"></script>
  <div class="pmain two">
   <section class="slots" aria-labelledby="dSlotsT"><h2 id="dSlotsT">Én plass per kategori</h2><div id="dMine" class="slots">
    ${CATEGORIES.map((c) => {
      const mine = entries.filter((e) => e.category === c.id);
      return html`${mine.map((e) => entrySlot(e, closed, feedback[e.id]))}${closed || resuming || full(c.id)
        ? (mine.length ? "" : html`<article class="slot dim"><span class="th">${ICON[c.id]}</span><span><span class="k">${c.name.toUpperCase()}</span><br><b class="d">Ingen bidrag</b></span></article>`)
        : html`<button type="button" class="slot" data-open="${c.id}" aria-controls="dSec-${c.id}" aria-expanded="false"><span class="th">${ICON.plus}</span><span><span class="k">${c.name.toUpperCase()}</span><br><b class="d">Legg til ${c.name.toLowerCase()}</b></span></button>`}`;
    })}
    ${entries.length ? "" : html`<p class="hint">Du har ikke sendt inn noe ennå.</p>`}
   </div>
   <p class="hint">${closed ? "Bidragene er låst etter fristen." : "Du kan trekke tilbake et bidrag som venter, og sende inn et nytt før fristen."}</p></section>
   <div id="wiz">${closed
     ? html`<section class="empty"><h2>Innsendingen er stengt</h2><p class="hint">Fristen var ${formatDate(s.deadline)}. Juryen vurderer bidragene, og alle kan stemme på nett.</p><a class="btn main" href="/stem-nett">Stem på nett</a></section>`
     : html`<noscript><div class="status bad">Innsendingen trenger JavaScript for å laste opp store filer i deler.</div></noscript>
   <section class="empty" id="dPick"${resuming ? html` hidden` : ""}><h2>Velg en tom plass for å sende inn</h2><p class="hint">Hver kategori har sitt eget skjema. Du kan sende inn ${s.maxPerCat > 1 ? `${s.maxPerCat} bidrag` : "ett bidrag"} i hver, og trekke tilbake et som venter.</p></section>
   <form id="dForm" class="dform" autocomplete="off" data-max-image-mb="${s.maxImageMB}" data-max-video-mb="${s.maxVideoMB}" data-reels-max-sec="${s.reelsMaxSec}" data-max-per-cat="${s.maxPerCat}"${resuming ? html` data-resume="${resuming.id}" data-resume-size="${resuming.file_size}"` : ""}>
   ${resuming ? html`<p class="status open" id="dResume">Velg den samme filen igjen for å fortsette opplastingen av «${resuming.title}». Delene som er lastet opp, er lagret.</p>` : ""}
   ${sections.map((c) => {
     const t = SECTIONS[c.id];
     const isFull = !resuming && full(c.id);
     return html`<fieldset class="dsec card wiz" data-dsec="${c.id}" id="dSec-${c.id}"${isFull ? html` disabled` : ""}${resuming ? "" : html` hidden`}>
    <legend><h2>Ny ${c.name.toLowerCase()}</h2></legend>${resuming ? "" : html`<button type="button" class="link dclose" data-close="${c.id}">Avbryt</button>`}
    <p class="stat dfull"${isFull ? "" : html` hidden`}>${isFull ? fullText(s, c) : ""}</p>
    <label class="drop">${ICON.up}<b>Slipp filen her, eller <u>velg fil</u></b><span class="hint">${t.file}. Filen sjekkes før opplastingen starter. Store filer lastes opp i deler, og du kan ta pause.</span><input type="file" id="dFile-${c.id}" accept="${t.accept}"></label>
    <ul id="dInfo-${c.id}" class="finfo" aria-live="polite" hidden></ul>
    <div class="reqs"><div><b>Kravene til ${c.name.toLowerCase()}</b><ul>${reqs(c).map((r) => html`<li class="o">${r}</li>`)}</ul></div><div><b>Etterpå</b><span class="hint">Du ser bidraget her med en gang, og statusen når arrangøren har sett på det.</span></div></div>
    ${resuming ? "" : html`<label class="f">Tittel<input type="text" id="dT-${c.id}" maxlength="80" placeholder="For eksempel «Første start»"></label>
    <label class="f">${t.link}<input type="url" id="dUrl-${c.id}" inputmode="url" maxlength="300" placeholder="https://"><small>${c.id === "film" ? "Filmen må være publisert på YouTube." : c.id === "reels" ? "Reelsen må være publisert som samarbeid med @harstadparagliding." : "Valgfritt."}</small></label>`}
   </fieldset>`;
   })}
   <div class="card wiz dfoot" id="dFoot"${resuming ? "" : html` hidden`}>
    ${resuming ? "" : html`<label class="chk"><input type="checkbox" id="dC1"><span>Jeg godtar <a href="/regler">reglene</a> og <a href="/personvern">personvernerklæringen</a>.</span></label>`}
    <div id="dUp" class="upbox" hidden>
     <div class="uphead"><b id="dUpName"></b><b class="d" id="dUpPct">0 %</b></div>
     <progress id="dUpBar" max="1000" value="0"></progress>
     <p class="hint" id="dUpTxt"></p>
     <p class="hint" id="dUpNote"></p>
     <div class="wfoot"><button type="button" class="btn" id="dUpPause">Pause</button><button type="button" class="btn" id="dUpCancel">Avbryt</button></div>
    </div>
    <div class="wfoot"><span class="hint">Arrangøren godkjenner bidragene før juryen får dem.</span><button type="submit" class="btn main big" id="dSend">${resuming ? "Fortsett opplastingen" : "Send inn"}</button></div>
   </div>
  </form>
  <script type="module" src="/assets/js/submit.js"></script>`}</div>
  </div>
 </div>`;
}

// «Logg ut» uten JavaScript (lenken i dHello): bekreft med en knapp, så utloggingen er en POST
export function renderLogout() {
  return shell("Logg ut", html`<form method="post" action="/logg-ut" class="card" id="dConfirm">
   <p>Trykk på knappen for å logge ut.</p>
   <button type="submit" class="btn main big full">Logg ut</button>
  </form>`);
}
