// «Meld fra»: ett skjema for feil, forslag, spørsmål og sikkerhetsproblemer. Blir en sak i det private repoet
// hpgt-com/form-submissions (som «Meld feil» på hpgt.com). Behandles av /meld-fra i src/worker/index.js.
import { html } from "./html.js";

export const FEEDBACK_TYPES = [
  ["feil", "Noe virker ikke", "Feil"],
  ["forslag", "Forslag til forbedring", "Forslag"],
  ["sporsmal", "Spørsmål om konkurransen", "Spørsmål"],
  ["sikkerhet", "Sikkerhetsproblem", "Sikkerhet"],
];

export const reportTitle = "Meld fra";

// I samme ramme som skjemaene i prototypen (.vote, .panel og label.f)
export function renderReport({ sitekey, testToken, msg, values = {} }) {
  const type = values.type ?? "feil";
  return html`<section class="view on" id="v-meld">
 <div class="vote">
  <div class="brand">Harstad Hang- og Paragliderklubb</div>
  <h1>${reportTitle}</h1>
  <p class="stat">Har du funnet en feil, har du et forslag eller lurer du på noe? Meldingen blir en sak i et lukket arkiv som bare de som har ansvaret for konkurransen og nettsidene, kan lese. E-post trenger du bare å oppgi hvis du vil ha svar.</p>
  ${msg ? html`<div class="banner${msg.kind === "error" ? " bad" : ""}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</div>` : ""}
  <form method="post" action="/meld-fra" class="panel dform">
   <fieldset class="cats"><legend class="stat">Hva gjelder det?</legend>
    ${FEEDBACK_TYPES.map(([value, label]) => html`<label class="inh"><input type="radio" name="type" value="${value}"${value === type ? html` checked` : ""} required><span>${label}</span></label>`)}
   </fieldset>
   <p class="n">Gjelder det et sikkerhetsproblem, beskriv det så godt du kan, men ikke legg ved passord eller personopplysninger. Bruker du GitHub, kan du også melde det etter <a href="https://github.com/hpgt-com/competition/blob/main/SECURITY.md">SECURITY.md</a>.</p>
   <label class="f">Hvilken side gjelder det? (valgfritt)<input type="text" id="report-page" name="side" maxlength="200" pattern="/[A-Za-z0-9\\/._~%\\-]*" spellcheck="false" placeholder="/delta" value="${values.page ?? ""}"></label>
   <label class="f">Hva vil du melde?<textarea id="report-message" name="melding" required minlength="5" maxlength="2000" rows="7">${values.message ?? ""}</textarea></label>
   <label class="f">E-post, hvis du vil ha svar (valgfritt)<input id="report-contact" name="kontakt" type="email" maxlength="254" autocomplete="email" value="${values.contact ?? ""}"></label>
   <div class="hp" aria-hidden="true"><label for="report-website">Nettside</label><input id="report-website" name="website" tabindex="-1" autocomplete="off"></div>
   ${testToken
     ? html`<input type="hidden" name="cf-turnstile-response" value="${testToken}">`
     : html`<div class="cf-turnstile" data-size="flexible" data-sitekey="${sitekey}" data-action="meldfra" data-language="nb"></div>
       <noscript><p class="msg">Skjemaet trenger JavaScript for å skille mennesker fra roboter.</p></noscript>`}
   <div class="acts"><button type="submit" class="btn main">Send</button></div>
  </form>
 </div>
</section>
${testToken ? "" : html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`}`;
}

export function renderReportSent() {
  return html`<section class="view on" id="v-meld">
 <div class="vote">
  <div class="brand">Harstad Hang- og Paragliderklubb</div>
  <h1>Takk</h1>
  <div class="status open" role="status">Meldingen er sendt. Har du oppgitt e-post, får du svar når noen har sett på den.</div>
  <p class="stat"><a href="/">Til forsiden</a></p>
 </div>
</section>`;
}
