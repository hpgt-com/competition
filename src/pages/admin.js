// Administratorenes sider bak Access. Godkjenning og avvisning med begrunnelse. Virker uten JavaScript.
import { html } from "./html.js";
import { CATEGORIES } from "../settings.js";
import { formatBytes } from "../file-rules.js";
import { STATUS_TEXT } from "./participant.js";

const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
const dims = (e) => [e.width && e.height ? `${e.width}×${e.height}` : "", typeof e.duration === "number" ? `${Math.round(e.duration)} s` : ""].filter(Boolean).join(", ");

export function renderAdminEntries(admin, entries, msg) {
  const counts = Object.fromEntries(["pending", "approved", "rejected"].map((s) => [s, entries.filter((e) => e.status === s).length]));
  return html`
    <h1>Bidrag</h1>
    ${adminNav("/admin/bidrag")}
    ${msg ? html`<p class="notice ${msg.kind}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
    <p>Innlogget som ${admin.email}. ${counts.pending} venter, ${counts.approved} godkjent, ${counts.rejected} avvist.</p>
    ${CATEGORIES.map((c) => {
      const list = entries.filter((e) => e.category === c.id);
      return html`<h2>${c.name} (${list.length})</h2>
        ${list.length
          ? html`<ul class="entries">${list.map(
              (e) => html`<li>
                <h3>${e.title}</h3>
                <p>${e.user_name || "(uten navn)"} · ${e.user_email} · <strong>${STATUS_TEXT[e.status]}</strong>
                  ${e.decided_by ? html` av ${e.decided_by}` : ""}</p>
                ${e.description ? html`<p>${e.description}</p>` : ""}
                <p><a href="/admin/bidrag/${e.id}/fil">Last ned ${e.file_name}</a> (${formatBytes(e.file_size)}${dims(e) ? `, ${dims(e)}` : ""})
                  ${e.url ? html` · <a href="${e.url}" rel="noopener noreferrer">Lenke</a>` : ""}</p>
                ${e.status === "rejected" ? html`<p>Begrunnelse: ${e.reject_reason}</p>` : ""}
                <form method="post" action="/admin/bidrag/${e.id}" class="decide">
                  <label for="reason-${e.id}">Begrunnelse ved avvisning</label>
                  <textarea id="reason-${e.id}" name="reason" rows="2" maxlength="1000"></textarea>
                  <button type="submit" name="decision" value="approve">Godkjenn</button>
                  <button type="submit" name="decision" value="reject" class="secondary">Avvis</button>
                </form>
              </li>`,
            )}</ul>`
          : html`<p>Ingen bidrag ennå.</p>`}`;
    })}
  `;
}

export { catName };

export function adminNav(path) {
  const links = [["/admin/bidrag", "Bidrag"], ["/admin/jury", "Jury"], ["/admin/innstillinger", "Innstillinger"], ["/admin/publiser", "Publiser"], ["/admin/aar", "Året"], ["/admin/logg", "Logg"], ["/kontroll", "Kontroll"]];
  return html`<nav aria-label="Admin"><ul class="tabs">${links.map(([href, label]) => html`<li><a href="${href}"${href === path ? html` aria-current="page"` : ""}>${label}</a></li>`)}</ul></nav>`;
}

const notice = (msg) => (msg ? html`<p class="notice ${msg.kind}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : "");

function groupFields(prefix, g = { name: "", email: "", members: [], share: { foto: 100, film: 100, reels: 100 } }) {
  return html`
    <label for="${prefix}-name">Navn på gruppen</label><input id="${prefix}-name" name="name" maxlength="80" required value="${g.name}">
    <label for="${prefix}-email">E-post <span class="hint">(gruppen logger inn med denne)</span></label>
    <input id="${prefix}-email" name="email" type="email" maxlength="254" required value="${g.email}">
    <label for="${prefix}-members">Medlemmer <span class="hint">(kommaseparert)</span></label>
    <input id="${prefix}-members" name="members" maxlength="500" value="${g.members.join(", ")}">
    <fieldset><legend>Andel av juryens poeng (%)</legend>
      ${CATEGORIES.map((c) => html`<label for="${prefix}-share-${c.id}">${c.name}</label>
        <input id="${prefix}-share-${c.id}" name="share_${c.id}" type="number" min="0" max="100" required value="${g.share[c.id]}">`)}
    </fieldset>`;
}

export function renderAdminJury({ groups, missing, totals, msg }) {
  return html`
    <h1>Jury og internettstemming</h1>
    ${adminNav("/admin/jury")}
    ${notice(msg)}
    <p>Stemmer på internett så langt: ${CATEGORIES.map((c) => `${c.name} ${totals[c.id] ?? 0}`).join(", ")}. Hvem som leder, vises ikke før kåringen.</p>
    <h2>Grupper</h2>
    ${groups.length ? "" : html`<p>Ingen jurygrupper ennå.</p>`}
    <ul class="entries">${groups.map((g) => html`<li>
      <h3>${g.name}</h3>
      <p>${g.email} · ${g.deliveredAt ? html`<strong>Levert</strong> ${g.deliveredAt.slice(0, 10)} av ${g.deliveredBy}` : html`${missing[g.id]} vurderinger mangler`}</p>
      ${g.deliveredAt ? html`<p>Andel: ${CATEGORIES.map((c) => `${c.name} ${g.share[c.id]} %`).join(", ")}</p>` : html`
        <form method="post" action="/admin/jury/${g.id}" class="form">${groupFields(`g-${g.id}`, g)}<button type="submit">Lagre</button></form>
        <form method="post" action="/admin/jury/${g.id}/inviter"><button type="submit" class="secondary">Send invitasjon på e-post</button></form>`}
    </li>`)}</ul>
    <h2>Ny gruppe</h2>
    <form method="post" action="/admin/jury" class="form">${groupFields("new")}<button type="submit">Legg til gruppen</button></form>
  `;
}

const field = (name, label, value, type = "text", extra = {}) => html`<label for="s-${name}">${label}</label>
  <input id="s-${name}" name="${name}" type="${type}" value="${value}"${extra.min !== undefined ? html` min="${extra.min}"` : ""}${extra.max !== undefined ? html` max="${extra.max}"` : ""}${extra.step ? html` step="${extra.step}"` : ""} required>`;

export function renderAdminSettings({ settings: s, errors = [], msg }) {
  return html`
    <h1>Innstillinger</h1>
    ${adminNav("/admin/innstillinger")}
    ${notice(msg)}
    ${errors.length ? html`<div class="notice error" role="alert"><p>Innstillingene ble ikke lagret:</p><ul>${errors.map((e) => html`<li>${e}</li>`)}</ul></div>` : ""}
    <p>Tidspunktene er norsk tid. Reglene og personvernerklæringen lages fra disse innstillingene.</p>
    <form method="post" action="/admin/innstillinger" class="form">
      <fieldset><legend>År og tema</legend>
        ${field("year", "År", s.year, "number", { min: 2026, max: 2100 })}
        ${field("photoTheme", "Tema for foto", s.photoTheme)}
      </fieldset>
      <fieldset><legend>Datoer</legend>
        ${field("periodFrom", "Materialet tatt fra", s.periodFrom, "date")}
        ${field("periodTo", "Materialet tatt til", s.periodTo, "date")}
        ${field("deadline", "Frist for innsending", s.deadline, "datetime-local")}
        ${field("webFrom", "Internettstemmingen åpner", s.webFrom, "date")}
        ${field("webTo", "Internettstemmingen stenger, og juryene leverer innen", s.webTo, "datetime-local")}
        ${field("eventDate", "Kåringen", s.eventDate, "date")}
        ${field("eventName", "Kåringen holdes på", s.eventName)}
      </fieldset>
      <fieldset><legend>Grenser</legend>
        ${field("maxPerCat", "Maks bidrag per kategori per deltaker", s.maxPerCat, "number", { min: 1, max: 5 })}
        ${field("maxVideoMB", "Maks størrelse på video (MB)", s.maxVideoMB, "number", { min: 100, max: 10000 })}
        ${field("maxImageMB", "Maks størrelse på bilder (MB)", s.maxImageMB, "number", { min: 5, max: 200 })}
        ${field("deleteAfterDays", "Personopplysninger slettes etter kåringen (dager)", s.deleteAfterDays, "number", { min: 1, max: 365 })}
        <label for="s-contact">Kontakt for spørsmål <span class="hint">(vises i reglene, valgfri)</span></label>
        <input id="s-contact" name="contact" maxlength="200" value="${s.contact}">
      </fieldset>
      <fieldset><legend>Poengberegning</legend>
        <label for="s-mode">Modus</label>
        <select id="s-mode" name="mode">${[["rank", "Plasspoeng for alle"], ["hybrid", "Juryen regnes om, publikum plasspoeng"], ["prop", "Andel av beste resultat"]].map(
          ([v, l]) => html`<option value="${v}"${s.mode === v ? html` selected` : ""}>${l}</option>`)}</select>
        ${field("wJ", "Vekt for juryen (%)", s.wJ, "number", { min: 0, max: 100, step: 10 })}
        ${field("wN", "Vekt for internett (%)", s.wN, "number", { min: 0, max: 100, step: 10 })}
        <p class="hint">Salen får resten.</p>
        <label for="s-juryReveal">Juryens poeng avsløres</label>
        <select id="s-juryReveal" name="juryReveal">${[["group", "Gruppe for gruppe"], ["all", "Samlet"]].map(
          ([v, l]) => html`<option value="${v}"${s.juryReveal === v ? html` selected` : ""}>${l}</option>`)}</select>
        <label class="choice"><input type="checkbox" name="whyFirst" value="1"${s.whyFirst ? html` checked` : ""}> Vis begrunnelsen før poengene</label>
      </fieldset>
      <fieldset><legend>Premier</legend>
        ${CATEGORIES.map((c) => [0, 1, 2].map((i) => html`<label for="p-${c.id}-${i}">${c.name}, ${i + 1}. plass</label>
          <input id="p-${c.id}-${i}" name="prize_${c.id}_${i}" maxlength="80" value="${s.prizes[c.id][i]}">`))}
      </fieldset>
      <button type="submit">Lagre innstillingene</button>
    </form>
  `;
}

export function renderAdminLog(rows) {
  return html`
    <h1>Logg</h1>
    ${adminNav("/admin/logg")}
    <p>De siste 500 endringene. Loggen kan ikke endres.</p>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Logg"><table>
      <thead><tr><th scope="col">Tid (UTC)</th><th scope="col">Hvem</th><th scope="col">Hva</th><th scope="col">Detaljer</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td>${r.at.slice(0, 16).replace("T", " ")}</td><td>${r.actor}</td><td>${r.action}</td><td>${r.details ?? ""}</td></tr>`)}</tbody>
    </table></div>
  `;
}

// Gjør skjemaet om til innstillinger med riktige typer. Kontrollen skjer i validateSettings.
export function settingsFromForm(form, current) {
  const num = (k) => (form.has(k) && form.get(k) !== "" ? Number(form.get(k)) : NaN);
  const str = (k) => String(form.get(k) ?? "").trim();
  const prizes = Object.fromEntries(CATEGORIES.map((c) => [c.id, [0, 1, 2].map((i) => str(`prize_${c.id}_${i}`).slice(0, 80))]));
  return {
    ...current,
    year: num("year"),
    photoTheme: str("photoTheme"),
    periodFrom: str("periodFrom"),
    periodTo: str("periodTo"),
    deadline: str("deadline").slice(0, 16),
    webFrom: str("webFrom"),
    webTo: str("webTo").slice(0, 16),
    eventDate: str("eventDate"),
    eventName: str("eventName"),
    maxPerCat: num("maxPerCat"),
    maxVideoMB: num("maxVideoMB"),
    maxImageMB: num("maxImageMB"),
    deleteAfterDays: num("deleteAfterDays"),
    contact: str("contact"),
    mode: str("mode"),
    wJ: num("wJ"),
    wN: num("wN"),
    juryReveal: str("juryReveal"),
    whyFirst: form.get("whyFirst") === "1",
    webAll: form.get("webAll") === "1",
    prizes,
  };
}

export function renderAdminPublish({ settings, githubReady, notDone }) {
  const options = [["winners", "Vinnere og premier"], ["scores", "Poengtabell"], ["jury", "Juryene"], ["images", "Innsendte bilder"], ["videos", "Videoer"], ["rules", "Regler"]];
  return html`
    <h1>Publiser på hpgt.com</h1>
    ${adminNav("/admin/publiser")}
    <p>Resultatene blir en side under Klubben → Konkurranser på hpgt.com, med bildene skalert ned og uten posisjon og andre
      opplysninger fra kameraet. Tekst som er skrevet i Pages CMS, som innledningen og sponsorene, blir stående.</p>
    <p>«Send til hpgt.com» sender siden til godkjenning. Den vises på hpgt.com når en med tilgang til nettsiden har godkjent
      den, vanligvis innen et døgn.</p>
    ${notDone.length ? html`<p class="notice error" role="alert">Kåringen er ikke ferdig i: ${notDone.join(", ")}. De kategoriene står uten resultater.</p>` : ""}
    <form id="publish-form" class="form" data-github="${githubReady ? "1" : "0"}" data-year="${settings.year}" method="get" action="/admin/publiser/visning" target="_blank">
      <fieldset><legend>Ta med</legend>
        ${options.map(([k, l]) => html`<label class="choice"><input type="checkbox" name="include" value="${k}" checked> ${l}</label>`)}
      </fieldset>
      <button type="submit" id="publish-preview" class="secondary">Forhåndsvis siden</button>
      <button type="button" id="publish-pr"${githubReady ? "" : html` disabled`}>Send til hpgt.com</button>
    </form>
    ${githubReady ? "" : html`<p class="hint">Sendingen er ikke satt opp (GitHub-appen «HPGT Competition»). Last ned pakken under, og gi den til en som har tilgang til nettsiden.</p>`}
    <p id="publish-status" role="status"></p>
    <details>
      <summary>For den som drifter nettsiden</summary>
      <p>Siden blir src/content/pages/konkurranser/${settings.year}.md i hpgt-web, og «Send til hpgt.com» lager en pull request
        med siden og bildene. Pakken har de samme filene med samme stier, til å legge inn for hånd.</p>
      <p><button type="button" id="publish-zip" class="secondary">Last ned pakke</button></p>
      <pre id="publish-preview-text" class="preview" tabindex="0"></pre>
    </details>
    <script type="module" src="/assets/js/publish.js"></script>
  `;
}

// Forhåndsvisningen i en egen fane, med stilene fra hpgt-web (public/assets/preview.css) i stedet for site.css
export function renderPublishPreview({ article }) {
  return html`<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Forhåndsvisning – HPGT</title>
  <meta name="robots" content="noindex">
  <meta name="color-scheme" content="light dark">
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/preview.css">
</head>
<body>
  <header class="preview-bar"><p><strong>Forhåndsvisning.</strong> Slik blir siden på hpgt.com. Den er ikke publisert.
    <a href="/admin/publiser">Tilbake til publisering</a></p></header>
  <main id="main">
${article}
  </main>
</body>
</html>
`.value;
}

export function renderAdminYear({ settings, wiped, due, deletionDate, msg }) {
  return html`
    <h1>Året</h1>
    ${adminNav("/admin/aar")}
    ${notice(msg)}
    <h2>Sikkerhetskopi</h2>
    <p>Alle data unntatt innlogginger, som JSON. Filene i R2 er ikke med. Kopien inneholder personopplysninger og lagres
      i klubbens Google Drive, ikke på egen PC.</p>
    <p><a class="button" href="/admin/sikkerhetskopi">Last ned sikkerhetskopi</a></p>
    <h2>Gjenoppretting</h2>
    <p>Bare inn i en tom database. For å gå tilbake i tid brukes D1 Time Travel (docs/operations.md).</p>
    <form method="post" action="/admin/gjenopprett" enctype="multipart/form-data" class="form">
      <label for="backup-file">Sikkerhetskopi (JSON)</label>
      <input id="backup-file" name="file" type="file" accept="application/json,.json" required>
      <button type="submit" class="secondary">Gjenopprett</button>
    </form>
    <h2>Personopplysninger</h2>
    ${wiped
      ? html`<p>Slettet ${wiped.slice(0, 10)}.</p>`
      : html`<p>Slettes automatisk ${deletionDate} (${settings.deleteAfterDays} dager etter kåringen): e-postadresser, innlogginger,
          stemmelogg og originalfiler. Navn og resultater blir stående.${due ? " Fristen er passert." : ""}</p>
        <form method="post" action="/admin/slett" class="form">
          <label for="confirm-delete">Skriv SLETT for å slette nå</label>
          <input id="confirm-delete" name="confirm" autocomplete="off" required pattern="SLETT">
          <button type="submit" class="secondary">Slett personopplysninger</button>
        </form>`}
    <h2>Nullstill til neste år</h2>
    <p>Sletter bidrag, juryer, stemmer og kåringen, og flytter datoene ett år fram. Loggen blir stående. Krever at
      personopplysningene er slettet og at resultatene er publisert.</p>
    <form method="post" action="/admin/nullstill" class="form">
      <label for="confirm-reset">Skriv NULLSTILL for å fortsette</label>
      <input id="confirm-reset" name="confirm" autocomplete="off" required pattern="NULLSTILL"${wiped ? "" : html` disabled`}>
      <button type="submit" class="secondary"${wiped ? "" : html` disabled`}>Nullstill til ${settings.year + 1}</button>
    </form>
  `;
}
