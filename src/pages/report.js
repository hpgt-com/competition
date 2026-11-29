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

export function renderReport({ sitekey, testToken, msg, values = {}, replyTo = "" }) {
  const type = values.type ?? "feil";
  return html`
    <h1>${reportTitle}</h1>
    ${msg ? html`<p class="notice ${msg.kind}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
    <p>Har du funnet en feil, har du et forslag eller lurer du på noe? Meldingen blir en sak i et lukket arkiv som bare de
      som har ansvaret for konkurransen og nettsidene, kan lese. E-post trenger du bare å oppgi hvis du vil ha svar.</p>
    <form method="post" action="/meld-fra" class="form">
      <fieldset><legend>Hva gjelder det?</legend>
        ${FEEDBACK_TYPES.map(([value, label]) => html`<label class="choice"><input type="radio" name="type" value="${value}"${value === type ? html` checked` : ""} required> ${label}</label>`)}
      </fieldset>
      <p class="hint">Gjelder det et sikkerhetsproblem, beskriv det så godt du kan, men ikke legg ved passord eller
        personopplysninger. Bruker du GitHub, kan du også melde det etter
        <a href="https://github.com/hpgt-com/competition/blob/main/SECURITY.md">SECURITY.md</a>.</p>
      <label for="report-page">Hvilken side gjelder det? <span class="hint">(valgfritt)</span></label>
      <input id="report-page" name="side" maxlength="200" pattern="/[A-Za-z0-9\\/._~%\\-]*" spellcheck="false" placeholder="/delta" value="${values.page ?? ""}">
      <label for="report-message">Hva vil du melde?</label>
      <textarea id="report-message" name="melding" required minlength="5" maxlength="2000" rows="7">${values.message ?? ""}</textarea>
      <label for="report-contact">E-post, hvis du vil ha svar <span class="hint">(valgfritt)</span></label>
      <input id="report-contact" name="kontakt" type="email" maxlength="254" autocomplete="email" value="${values.contact ?? ""}">
      <div class="hp" aria-hidden="true"><label for="report-website">Nettside</label><input id="report-website" name="website" tabindex="-1" autocomplete="off"></div>
      ${testToken
        ? html`<input type="hidden" name="cf-turnstile-response" value="${testToken}">`
        : html`<div class="cf-turnstile" data-sitekey="${sitekey}" data-action="meldfra" data-language="nb"></div>
          <noscript><p class="notice error">Skjemaet trenger JavaScript for å skille mennesker fra roboter.${replyTo ? html` Du kan også sende e-post til <a href="mailto:${replyTo}">${replyTo}</a>.` : ""}</p></noscript>`}
      <button type="submit">Send</button>
    </form>
    ${testToken ? "" : html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`}
  `;
}

export function renderReportSent() {
  return html`
    <h1>Takk</h1>
    <p class="notice ok" role="status">Meldingen er sendt. Har du oppgitt e-post, får du svar når noen har sett på den.</p>
    <p><a href="/">Til forsiden</a></p>
  `;
}
