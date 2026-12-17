// Administratorenes sider bak Access. Godkjenning og avvisning med begrunnelse. Virker uten JavaScript.
import { html } from "./html.js";
import { arrTop, renderAdminOverview, renderAdminAccess, renderMore, arrIcon } from "./arr.js";
import { CATEGORIES, formatDate } from "../settings.js";
import { TEST_PHASES, phaseInstant, utcToOslo } from "../time.js";
import { formatBytes } from "../file-rules.js";
import { STATUS_TEXT } from "./participant.js";
import { shortDate } from "./jury.js";
import { CONTACT_KINDS, CONTACT_STATUS, CONTACT_STEPS, stepDone } from "../contacts.js";
import { memberState } from "../members.js";
import { prizeParts } from "./home.js";
import { sponsorList, juryList } from "../sponsors.js";

const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
const dims = (e) => [e.width && e.height ? `${e.width}×${e.height}` : "", typeof e.duration === "number" ? `${Math.round(e.duration)} s` : ""].filter(Boolean).join(", ");

// Hver side i Admin har overskriften med fasen (arrTop) og kortene sine, som visningene #admin-… i prototypen. Menyen
// står i layouten (page() med arr). info: { settings, phase } til fasen i overskriften.
function adminPage(path, body, msg, info, actions = "") {
  return html`<section class="apage" id="v-admin">
  ${arrTop(path, info, actions)}
  ${msg ? html`<div class="banner${msg.kind === "error" ? " bad" : ""}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</div>` : ""}
  ${body}
</section>`;
}

// Medlemskapet til den som sendte inn, fra medlemslisten (beslutning 0009)
function memberChip(e, members, settings) {
  if (!members?.count) return "";
  const m = memberState(members.count, members.rows.get(String(e.user_email).toLowerCase()), settings);
  if (m.state === "match") return html`<p class="mchip ok">✓ Medlem: e-posten er i medlemslisten${e.decided_by === "medlemslisten" ? ", godkjent automatisk" : ""}</p>`;
  if (m.state === "late") return html`<p class="mchip warn">! Meldt inn ${m.joined ? formatDate(m.joined) : "uten dato"}, etter ${formatDate(m.by)}. Sjekk i Min idrett.</p>`;
  return html`<p class="mchip warn">! E-posten er ikke i medlemslisten. Sjekk medlemskapet i Min idrett før du godkjenner.</p>`;
}

// Bidrag, som visningen admin-bidrag i prototypen: fanene Venter, Godkjent og Avvist (?vis=), og ett kort per bidrag
// med bildet, kategorien, innsenderen, medlemskapet og knappene. Virker uten JavaScript.
export const ENTRY_TABS = [["venter", "pending", "Venter"], ["godkjent", "approved", "Godkjent"], ["avvist", "rejected", "Avvist"]];
export function renderAdminEntries(admin, entries, msg, info, members = null, vis = "venter") {
  const tab = ENTRY_TABS.find(([k]) => k === vis) ?? ENTRY_TABS[0];
  const counts = Object.fromEntries(ENTRY_TABS.map(([k, st]) => [k, entries.filter((e) => e.status === st).length]));
  const list = entries.filter((e) => e.status === tab[1]);
  const thumb = (e) => e.file_type?.startsWith("image/")
    ? html`<a class="thb" href="/admin/bidrag/${e.id}/fil?vis=1" target="_blank" rel="noopener"><img src="/admin/bidrag/${e.id}/fil?vis=1" alt="Se «${e.title}» i full størrelse" loading="lazy"><span class="zm" aria-hidden="true">⤢ Se større</span></a>`
    : html`<span class="thb vthumb"><span class="vid">${e.category === "reels" ? "Reel" : "Film"}</span></span>`;
  const reject = (e) => html`<details class="rej"${msg?.kind === "error" && e.status === "pending" ? html` open` : ""}><summary class="btn">Avvis …</summary>
     <label class="f">Begrunnelse ved avvisning<textarea name="reason" rows="3" maxlength="1000"></textarea></label>
     <button type="submit" class="btn main" name="decision" value="reject">Avvis</button></details>`;
  return adminPage("/admin/bidrag", html`
  <p class="hint">${!(info?.nav?.areas ?? ["oppsett"]).includes("oppsett") && !members?.count ? html`Sjekk at innsenderen er medlem i KlubbAdmin i Min idrett før du godkjenner.` : members?.count ? html`Medlemslisten har ${members.count} medlemmer. Bidrag fra dem godkjennes automatisk.` : html`Ingen medlemsliste ennå. <a href="/admin/medlemmer">Last opp medlemslisten</a>, så godkjennes bidrag fra medlemmer automatisk.`} Innlogget som ${admin.email}.</p>
  <nav class="seg" aria-label="Status">${ENTRY_TABS.map(([k, , t]) => html`<a href="/admin/bidrag?vis=${k}"${k === tab[0] ? html` aria-current="page"` : ""}>${t} (${counts[k]})</a>`)}</nav>
  ${list.length ? html`<div class="ecards">${list.map((e) => html`<article class="card ec it">${thumb(e)}<div class="b">
     <span class="k">${catName(e.category).toUpperCase()} · ${e.user_name || "(uten navn)"}</span>
     <h3>${e.title}</h3>
     <span class="hint">${e.user_email} · <b>${STATUS_TEXT[e.status]}</b>${e.decided_by ? html` av ${e.decided_by}` : ""}</span>
     ${memberChip(e, members, info?.settings)}
     ${e.description ? html`<p class="hint">${e.description}</p>` : ""}
     <span class="hint"><a href="/admin/bidrag/${e.id}/fil">Last ned ${e.file_name}</a> (${formatBytes(e.file_size)}${dims(e) ? `, ${dims(e)}` : ""})${e.url ? html` · <a href="${e.url}" rel="noopener noreferrer">Lenke ↗</a>` : ""}</span>
     ${e.status === "rejected" ? html`<span class="st bad">Avvist: ${e.reject_reason}</span>` : ""}
     <form method="post" action="/admin/bidrag/${e.id}" class="decide"><input type="hidden" name="vis" value="${tab[0]}">
      ${e.status === "approved" ? reject(e) : html`<div class="two"><button type="submit" class="btn main" name="decision" value="approve">Godkjenn</button>${e.status === "pending" ? reject(e) : ""}</div>`}
     </form>
    </div></article>`)}</div>`
    : html`<section class="empty"><h2>${tab[0] === "venter" ? "Ingen bidrag venter" : "Ingen her"}</h2>${tab[0] === "venter" ? html`<p class="hint">Alt er behandlet. Nye bidrag dukker opp her.</p><a class="btn main" href="/admin">Tilbake til oversikten</a>` : ""}</section>`}`, msg, info);
}

export { catName };

// Medlemslisten fra KlubbAdmin (beslutning 0009). Filen leses i nettleseren (public/assets/js/members.js), og bare
// e-postadressene og innmeldingsdatoene sendes til appen.
export function renderAdminMembers({ members, settings: s, joinedBy, msg }, info) {
  return adminPage("/admin/medlemmer", html`
  <div class="panel">
   <h3 aria-level="2">${members.count ? `${members.count} medlemmer i listen` : "Ingen medlemsliste ennå"}</h3>
   <p class="stat">Eksporter de aktive medlemmene fra KlubbAdmin til Excel eller CSV med feltene <b>E-post</b> og <b>Innmeldingsdato</b>, og last opp filen her. Bidrag fra en e-postadresse i listen godkjennes automatisk. Er e-posten ikke i listen${joinedBy ? ", eller er innsenderen meldt inn for kort tid før fristen" : ""}, havner bidraget under Bidrag › Venter, og arrangøren slår opp innsenderen i Min idrett og godkjenner for hånd. Listen lastes opp ved starten av sesongen. Den som melder seg inn senere, godkjennes for hånd, eller du kan laste opp en oppdatert liste.</p>
   ${members.count ? html`<p class="stat">Lastet opp ${formatDate(members.uploadedAt.slice(0, 10))}.</p>` : ""}
   <form class="gform" id="mForm">
    <label class="drop" for="mFile">${arrIcon("up")}<b>Slipp Excel- eller CSV-filen her, eller <u>velg fil</u></b><span class="hint">Bare e-post og innmeldingsdato brukes. Listen slettes sammen med de andre personopplysningene.</span><input type="file" id="mFile" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required aria-label="Velg medlemslisten (Excel eller CSV)"></label>
    <p class="stat" id="mPreview" aria-live="polite"></p>
    <div class="acts"><button type="submit" class="btn main" id="mSend" disabled>Last opp medlemslisten</button></div>
    <p class="msg" id="mMsg" role="status"></p>
   </form>
   <noscript><p class="msg">Filen leses i nettleseren, så opplastingen trenger JavaScript.</p></noscript>
   <form method="post" action="/admin/medlemmer/krav" class="mkrav">
    <label class="f" for="mMonths">Må ha vært medlem minst (måneder før fristen)<input type="number" id="mMonths" name="minMemberMonths" min="0" max="24" inputmode="numeric" required value="${String(s.minMemberMonths ?? 0)}"><small class="hint">${joinedBy ? html`0 betyr ingen krav. Med ${s.minMemberMonths} måneder må innsenderen være meldt inn senest ${formatDate(joinedBy)}.` : "0 betyr ingen krav."}</small></label>
    <div class="acts"><button type="submit" class="btn">Lagre kravet</button></div>
   </form>
  </div>
  ${members.count ? html`<form method="post" action="/admin/medlemmer/slett" class="panel">
   <h3 aria-level="2">Slett medlemslisten</h3>
   <p class="stat">Uten liste godkjennes alle bidrag for hånd. Bidrag som allerede er godkjent, blir stående.</p>
   <div class="acts"><button type="submit" class="btn">Slett medlemslisten</button></div>
  </form>` : ""}
  <script type="module" src="/assets/js/members.js"></script>`, msg, info);
}



function groupFields(prefix, g = { name: "", email: "", members: [], share: { foto: 100, film: 100, reels: 100 } }) {
  return html`<label class="f">Navn på jurygruppen<input type="text" id="${prefix}-name" name="name" maxlength="80" required value="${g.name}"></label>
    <label class="f">E-post (gruppen logger inn med denne)<input id="${prefix}-email" name="email" type="email" maxlength="254" required value="${g.email}"></label>
    <label class="f">Medlemmer, kommaseparert<input type="text" id="${prefix}-members" name="members" maxlength="500" value="${g.members.join(", ")}"></label>
    <div><span class="stat">Vekt per kategori (andel av juryens poeng, %)</span><div class="crit crit3">${CATEGORIES.map((c) => html`<label>${c.name}<input id="${prefix}-share-${c.id}" name="share_${c.id}" type="number" min="0" max="100" required value="${g.share[c.id]}"></label>`)}</div></div>`;
}

const PROGRESS_TEXT = { done: "Vurdert", missing: "Mangler", inhabil: "Inhabil" };
const when = (iso, none) => (iso ? shortDate(iso) : none);

// Hva admin ser om en gruppe: når den sist var aktiv, og fremdriften per bidrag uten poeng og begrunnelse
function groupStatus(g, progress, activity) {
  const done = (c) => c.entries.filter((e) => e.status !== "missing").length;
  return html`<p class="stat">Invitasjon: ${when(activity.invitedAt, "ikke sendt")}${activity.remindedAt ? ` · Påminnelse: ${shortDate(activity.remindedAt)}` : ""}</p>
     <p class="stat">Sist lagret: ${when(activity.savedAt, "ingen vurderinger ennå")}${activity.loginAt ? ` · Sist innlogget: ${shortDate(activity.loginAt)}` : ""}</p>
     ${progress.length ? html`<details>
      <summary class="stat">Fremdrift: ${progress.map((c) => `${CATEGORIES.find((k) => k.id === c.category).name} ${done(c)}/${c.entries.length}`).join(", ")}</summary>
      <div class="scroll" tabindex="0" role="region" aria-label="Fremdrift for ${g.name}"><table><thead><tr><th>Bidrag</th><th>Kategori</th><th>Status</th></tr></thead><tbody>${progress.flatMap((c) => c.entries.map((e) => html`<tr><td>${e.title}</td><td>${CATEGORIES.find((k) => k.id === c.category).name}</td><td>${PROGRESS_TEXT[e.status]}</td></tr>`))}</tbody></table></div>
      <p class="n">Poeng og begrunnelser vises ikke for admin før kåringen.</p>
     </details>` : ""}`;
}

// Jury, som visningen admin-jury i prototypen: fremdriften per kategori, ett kort per jurygruppe og en ny gruppe
export function renderAdminJury({ groups, missing, progress = {}, activity = {}, closed = false, totals, msg, info }) {
  const catDone = (cat) => {
    let done = 0, all = 0;
    for (const g of groups) for (const c of (progress[g.id] ?? []).filter((x) => x.category === cat)) {
      all += c.entries.length;
      done += c.entries.filter((e) => e.status !== "missing").length;
    }
    return { done, all };
  };
  const allDelivered = groups.length > 0 && groups.every((g) => g.deliveredAt);
  return adminPage("/admin/jury", html`
  <div class="jg">${CATEGORIES.map((c) => {
    const { done, all } = catDone(c.id);
    const full = all > 0 && done === all;
    return html`<section class="card"><div class="jgh"><h2>${c.name}</h2><span class="st ${allDelivered || full ? "ok" : "wait"}">${all ? `${done} av ${all} vurdert` : allDelivered ? "✓ Levert" : "Ingen bidrag ennå"}</span></div><progress class="pbar${full ? " full" : ""}" max="${String(all || 1)}" value="${String(done)}" aria-label="${c.name}: ${done} av ${all} vurdert"></progress></section>`;
  })}
   <section class="card"><div class="jgh"><h2>Stemmer på nett</h2></div><p class="hint">Så langt: ${CATEGORIES.map((c) => `${c.name} ${totals[c.id] ?? 0}`).join(", ")}. Hvem som leder, vises ikke før kåringen.</p></section>
  </div>
  <h2 class="sech">Jurygruppene</h2>
  <p class="hint">Hver jurygruppe logger inn med e-postadressen sin og leverer vurderingen samlet. Medlemmene velger navnet sitt når de åpner juryvisningen. Har dere flere grupper, regnes hver gruppes poeng om for seg, slik at alle teller like mye. Admin ser om bidragene er vurdert, men ikke poengene eller begrunnelsene. De vises først under kåringen. Jurymedlemmene kan ikke delta i konkurransen.</p>
  <div class="jg">${groups.map((g) => html`<section class="card gcard">
     <div class="jgh"><h2>${g.name}</h2><span class="st ${g.deliveredAt ? "ok" : "wait"}">${g.deliveredAt ? "✓ Levert" : `${missing[g.id]} vurderinger mangler`}</span></div>
     <p class="hint">${g.email}${g.deliveredAt ? html` · Levert ${g.deliveredAt.slice(0, 10)} av ${g.deliveredBy}` : ""}</p>
     ${g.members.length ? html`<ul>${g.members.map((m) => html`<li><span>${m}</span><span class="hint">Jurymedlem</span></li>`)}</ul>` : ""}
     ${groupStatus(g, progress[g.id] ?? [], activity[g.id] ?? {})}
     ${g.deliveredAt ? html`<p class="stat">Andel: ${CATEGORIES.map((c) => `${c.name} ${g.share[c.id]} %`).join(", ")}</p>` : html`
     <details class="gedit"><summary>Endre gruppen</summary><form method="post" action="/admin/jury/${g.id}" class="gform">${groupFields(`g-${g.id}`, g)}<div class="acts"><button type="submit" class="btn main">Lagre</button></div></form></details>
     <div class="acts"><form method="post" action="/admin/jury/${g.id}/inviter"><button type="submit" class="btn">Send invitasjon på e-post</button></form>${closed ? "" : html`<form method="post" action="/admin/jury/${g.id}/paaminn"><button type="submit" class="btn">Send påminnelse</button></form>`}</div>`}
    </section>`)}
    <form method="post" action="/admin/jury" class="card gcard gform"><h2>Ny gruppe</h2>${groupFields("new")}<div class="acts"><button type="submit" class="btn main">Legg til gruppen</button></div></form>
  </div>
  ${groups.length ? renderJuryLogos(groups, info?.settings) : ""}`, msg, info, html`<a class="btn ah-act" href="/jury" target="_blank" rel="noopener">Åpne juryvisningen ↗</a>`);
}

const field = (name, label, value, type = "text", extra = {}) => html`<label class="f${extra.full ? " full" : ""}">${label}<input id="s-${name}" name="${name}" type="${type}" value="${value}"${extra.min !== undefined ? html` min="${extra.min}"` : ""}${extra.max !== undefined ? html` max="${extra.max}"` : ""}${extra.step ? html` step="${extra.step}"` : ""}${extra.optional ? "" : html` required`}${extra.maxlength ? html` maxlength="${extra.maxlength}"` : ""}></label>`;

// testPhase: fasen i testmiljøet («» er ekte dato), eller null utenfor testmiljøet (da vises ikke skjemaet)
export function renderAdminSettings({ settings: s, errors = [], msg, info, testPhase = null }) {
  return adminPage("/admin/innstillinger", html`
  ${errors.length ? html`<div class="banner bad" role="alert">Innstillingene ble ikke lagret: ${errors.join(" ")}</div>` : ""}
  ${testPhase !== null ? html`<form method="post" action="/admin/testfase" class="panel" id="aTestPhase">
   <h3 aria-level="2">Testmiljøet: testfase</h3>
   <p class="n">Bare i testmiljøet. Appen later som datoen er midt i fasen, regnet fra datoene under, så hele kjeden kan prøves uten å endre dem: send inn, vurder og stem på nett, og kjør kåringen. Stemmingen i salen styres fra Kåring og avhenger ikke av datoen.</p>
   <div class="form">
    <label class="f" for="s-testPhase">Fase<select id="s-testPhase" name="phase">${TEST_PHASES.map(([id, label]) => html`<option value="${id}"${id === testPhase ? html` selected` : ""}>${label}</option>`)}</select></label>
   </div>
   <p class="stat">${testPhase ? `Appen later nå som det er ${formatDate(utcToOslo(phaseInstant(s, testPhase)))}.` : "Appen bruker dagens dato."}</p>
   <div class="acts"><button type="submit" class="btn main">Bruk fasen</button></div>
  </form>` : ""}
  <form method="post" action="/admin/innstillinger" class="settings">
   <div class="grid2">
    <div class="panel">
     <h3 aria-level="2">Konkurransen</h3>
     <div class="form">
      ${field("year", "År", s.year, "number", { min: 2026, max: 2100 })}
      ${field("photoTheme", "Tema for foto", s.photoTheme)}
      ${field("periodFrom", "Materiale fra", s.periodFrom, "date")}
      ${field("periodTo", "Materiale til", s.periodTo, "date")}
      ${field("deadline", "Frist for innsending", s.deadline, "datetime-local")}
      ${field("eventDate", "Dato for kåringen", s.eventDate, "date")}
      ${field("eventText", "Når kåringen skjer, mens datoen er foreløpig (f.eks. «november eller desember». Tom: datoen vises)", s.eventText, "text", { optional: true, maxlength: 60 })}
      ${field("webFrom", "Internettstemmingen åpner", s.webFrom, "date")}
      ${field("webTo", "Internettstemmingen stenger, og juryene leverer innen", s.webTo, "datetime-local")}
      ${field("maxPerCat", "Maks bidrag per kategori per deltaker", s.maxPerCat, "number", { min: 1, max: 5 })}
      ${field("minMemberMonths", "Medlem minst antall måneder før fristen (0: ingen krav)", s.minMemberMonths, "number", { min: 0, max: 24 })}
      ${field("contact", "Kontakt for konkurransen (valgfri)", s.contact, "text", { full: true, optional: true, maxlength: 200 })}
     </div>
     <p class="n">Tidspunktene er norsk tid. Brukes i reglene, personvernerklæringen og påmeldingssiden. <a href="/regler">Se reglene</a></p>
    </div>
    <div class="panel">
     <h3 aria-level="2">Personvern og filer</h3>
     <div class="form">
      ${field("deleteAfterDays", "Slett personopplysninger antall dager etter kåringen", s.deleteAfterDays, "number", { min: 1, max: 365 })}
      ${field("maxVideoMB", "Maks størrelse på videofil (MB)", s.maxVideoMB, "number", { min: 100, max: 10000 })}
      ${field("maxImageMB", "Maks størrelse på bildefil (MB)", s.maxImageMB, "number", { min: 5, max: 200 })}
      ${field("reelsMaxSec", "Maks lengde på reels (sekunder)", s.reelsMaxSec, "number", { min: 20, max: 90 })}
     </div>
     <p class="stat">Slettes: e-postadresser til deltakere og juryer, innlogginger og stemmelogg. Beholdes: bidrag, resultater og navn som er publisert.</p>
    </div>
   </div>
   <div class="panel">
    <h3 aria-level="2">Poengberegning</h3>
    <div class="form">
     <label class="f">Formel<select id="s-mode" name="mode">${[["rank", "Plassering"], ["hybrid", "Kombinert"], ["prop", "Proporsjonal"]].map(([v, l]) => html`<option value="${v}"${s.mode === v ? html` selected` : ""}>${l}</option>`)}</select></label>
     <label class="f">Juryens poeng avsløres<select id="s-juryReveal" name="juryReveal">${[["group", "Gruppe for gruppe"], ["all", "Samlet"]].map(([v, l]) => html`<option value="${v}"${s.juryReveal === v ? html` selected` : ""}>${l}</option>`)}</select></label>
     ${field("wJ", "Vekt for juryen (%)", s.wJ, "number", { min: 0, max: 100, step: 10 })}
     ${field("wN", "Vekt for internett (%)", s.wN, "number", { min: 0, max: 100, step: 10 })}
    </div>
    <p class="n">Salen får resten. Formelen og vektene kan også endres under Kåring.</p>
    <label class="inh"><input type="checkbox" name="whyFirst" value="1"${s.whyFirst ? html` checked` : ""}> Vis bidraget og juryens begrunnelse før hvert jurypoeng</label>
    <label class="inh"><input type="checkbox" name="webAll" value="1"${s.webAll ? html` checked` : ""}> Vis poengene fra internett samlet i én runde</label>
    ${field("topN", "Vises enkeltvis i hver runde (topp)", s.topN, "number", { min: 0, max: 20, step: 1 })}
    <p class="n">De andre bidragene i runden får poengene samlet i ett klikk først, som i Eurovision. 0 viser alle enkeltvis.</p>
   </div>
   <div class="acts"><button type="submit" class="btn main">Lagre innstillingene</button></div>
  </form>`, msg, info);
}

export function renderAdminLog(rows, info) {
  return adminPage("/admin/logg", html`
  <div class="panel">
   <h3 aria-level="2">Endringslogg</h3>
   <p class="n">De siste 500 endringene, med hvem og når. Loggen kan ikke endres.</p>
   <div class="scroll" tabindex="0" role="region" aria-label="Logg"><table class="stack"><thead><tr><th>Tid (UTC)</th><th>Hvem</th><th>Hva</th><th>Detaljer</th></tr></thead>
    <tbody>${rows.map((r) => html`<tr><td data-l="Tid" class="nowrap">${r.at.slice(0, 16).replace("T", " ")}</td><td data-l="Hvem">${r.actor}</td><td data-l="Hva">${r.action}</td><td data-l="Detaljer">${r.details ?? ""}</td></tr>`)}</tbody>
   </table></div>
  </div>`, null, info);
}

// Gjør skjemaet om til innstillinger med riktige typer. Kontrollen skjer i validateSettings.
export function settingsFromForm(form, current) {
  const num = (k) => (form.has(k) && form.get(k) !== "" ? Number(form.get(k)) : NaN);
  const str = (k) => String(form.get(k) ?? "").trim();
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
    eventText: str("eventText").trim().slice(0, 60),
    maxPerCat: num("maxPerCat"),
    minMemberMonths: num("minMemberMonths"),
    maxVideoMB: num("maxVideoMB"),
    maxImageMB: num("maxImageMB"),
    reelsMaxSec: num("reelsMaxSec"),
    deleteAfterDays: num("deleteAfterDays"),
    contact: str("contact"),
    mode: str("mode"),
    wJ: num("wJ"),
    wN: num("wN"),
    juryReveal: str("juryReveal"),
    whyFirst: form.get("whyFirst") === "1",
    webAll: form.get("webAll") === "1",
    topN: num("topN"),
  };
}

// Én premie per linje, med sponsoren i parentes eller etter en skråstrek («Gavekort 1 500 kr / Sponsor A»). Lagres
// som «Gavekort 1 500 kr (Sponsor A) + Klubbjakke (HPGT)», som pallen, resultatlisten og forsiden viser.
export function prizeFromLines(text) {
  return String(text ?? "")
    .split(/\r?\n|\s+\+\s+/)
    .map((l) => l.replace(/[\u0000-\u001f\u007f]/g, "").trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(.*\S)\s+\/\s+(\S.*)$/.exec(l);
      return m ? `${m[1]} (${m[2]})` : l;
    })
    .join(" + ")
    .slice(0, 200);
}

// Sponsoren i parentes sist vises etter en skråstrek i boksene, som i prototypen: «Gavekort 1 500 kr / Sponsor A»
const slashSponsor = (prize) => prize.replace(/^(.*\S)\s*\(([^()]+)\)$/, "$1 / $2");

// Premiene fra skjemaet på /admin/premier
export function prizesFromForm(form, current) {
  return {
    ...current,
    prizes: Object.fromEntries(CATEGORIES.map((c) => [c.id, [0, 1, 2].map((i) => prizeFromLines(form.get(`prize_${c.id}_${i}`)))])),
  };
}

// Sponsorene, som kortet «Sponsorene» i den klikkbare prototypen: én rad per sponsor med logo, lenke og hvit bakgrunn.
// Hver rad er et eget skjema fordi logoen lastes opp (multipart). Uten logo vises navnet.
// Logoene til jurygruppene, som i kortet «Juryen på storskjermen» i prototypen
function renderJuryLogos(groups, s) {
  const list = juryList(groups, s ?? { juryInfo: {} });
  return html`<section class="card spc" id="jurylogo" aria-labelledby="jlH">
   <div class="sph"><div><h2 class="d" id="jlH">Juryen på storskjermen</h2><p class="hint">Hver jurygruppe kan ha logo. Juryen vises over sponsorene i «Takk til juryen og sponsorene» etter at vinneren i siste kategori er kåret.</p></div></div>
   <ul class="spl">${list.map((x, i) => html`<li><form method="post" action="/admin/jury/logo" enctype="multipart/form-data" class="spf-row" aria-label="Logo for ${x.name}">
     <input type="hidden" name="group" value="${groups[i].id}">
     <span class="lgb${x.white ? " wb" : ""}">${x.logo ? html`<img src="/skjerm/sponsor/${x.logo}" alt="${x.name}">` : html`<b>${x.name}</b>`}</span>
     <span class="spn"><b>${x.name}</b><small>Jurygruppe</small></span>
     <label class="btn spf">${x.logo ? "Bytt logo" : "Velg logo"}<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" aria-label="Logo for ${x.name}"></label>
     <label class="wbt"><input type="checkbox" name="white" value="1"${x.white ? html` checked` : ""}><span>Hvit bakgrunn</span></label>
     ${x.logo ? html`<label class="wbt"><input type="checkbox" name="removeLogo" value="1"><span>Fjern logoen</span></label>` : html`<span class="st wait">Mangler logo</span>`}
     <button type="submit" class="btn main">Lagre</button>
    </form></li>`)}</ul>
   <p class="hint">Logoen bør være PNG eller WebP med gjennomsiktig bakgrunn og lys tekst. Kryss av for «Hvit bakgrunn» hvis logoen er mørk. Opptil 1 MB.</p>
  </section>`;
}

function renderSponsors(s) {
  const list = sponsorList(s);
  const logo = (x) => html`<span class="lgb${x.white ? " wb" : ""}">${x.logo ? html`<img src="/skjerm/sponsor/${x.logo}" alt="${x.name}">` : html`<b>${x.name}</b>`}</span>`;
  return html`<section class="card spc" id="sponsorer" aria-labelledby="spH">
   <div class="sph"><div><h2 class="d" id="spH">Sponsorene</h2><p class="hint">Hentes fra premiene over, og du kan legge til sponsorer som ikke har gitt en premie. Last opp logoen og legg inn lenken. Sponsorene vises med logo på storskjermen i «Takk til juryen og sponsorene», etter at vinneren i siste kategori er kåret.</p></div><a class="btn" href="/skjerm" target="_blank" rel="noopener">Åpne storskjermen ↗</a></div>
   ${list.length ? html`<ul class="spl">${list.map((x, i) => html`<li><form method="post" action="/admin/premier/sponsor" enctype="multipart/form-data" class="spf-row" aria-label="${x.name}">
     <input type="hidden" name="name" value="${x.name}">
     ${logo(x)}
     <span class="spn"><b>${x.name}</b><small>${x.gave.length ? x.gave.join(" · ") : "Uten premie"}</small></span>
     <label class="f spu">Lenke<input type="url" name="url" inputmode="url" maxlength="200" placeholder="https://firma.no" value="${x.url}"></label>
     <label class="btn spf">${x.logo ? "Bytt logo" : "Velg logo"}<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" aria-label="Logo for ${x.name}"></label>
     <label class="wbt"><input type="checkbox" name="white" value="1"${x.white ? html` checked` : ""}><span>Hvit bakgrunn</span></label>
     ${x.logo ? html`<label class="wbt"><input type="checkbox" name="removeLogo" value="1"><span>Fjern logoen</span></label>` : html`<span class="st wait">Mangler logo</span>`}
     <button type="submit" class="btn main" id="sp-save-${i}">Lagre</button>
    </form>${x.extra ? html`<form method="post" action="/admin/premier/sponsor/fjern" class="sprm"><input type="hidden" name="name" value="${x.name}"><button type="submit" class="btn" aria-label="Fjern ${x.name}">Fjern</button></form>` : ""}</li>`)}</ul>` : html`<p class="hint">Ingen sponsorer ennå. Skriv sponsoren etter en skråstrek i premiene over, eller legg til en sponsor uten premie.</p>`}
   <form method="post" action="/admin/premier/sponsor/ny" class="addu"><label class="f">Sponsor uten premie<input type="text" name="name" maxlength="80" placeholder="Firmanavn" required></label><button type="submit" class="btn main">Legg til</button></form>
   <p class="hint">Logoen bør være PNG eller WebP med gjennomsiktig bakgrunn og lys tekst, så den synes på den mørke storskjermen. Kryss av for «Hvit bakgrunn» hvis logoen er mørk. Opptil 1 MB.</p>
  </section>`;
}

// «Premier» under Mer, som visningen admin-premier i den klikkbare prototypen: ett kort per kategori med én boks per plass
export function renderAdminPrizes({ settings: s, errors = [], msg, info }) {
  return adminPage("/admin/premier", html`
  ${errors.length ? html`<div class="msg err" role="alert"><ul>${errors.map((e) => html`<li>${e}</li>`)}</ul></div>` : ""}
  <form method="post" action="/admin/premier" class="prz-form">
   <p class="hint lead-h">Én premie per linje, med sponsoren i parentes eller etter en skråstrek: <b>Gavekort 1 500 kr / Sponsor A</b>. Den første er hovedpremien: den vises stort på pallen. De andre vises under den. Sponsoren står i parentes bak premien overalt: på forsiden, på pallen og i resultatlisten. La boksen stå tom hvis plassen ikke har premie.</p>
   <div class="ecards">${CATEGORIES.map((c) => html`<section class="card prz"><h2 class="d">${c.name}</h2>${[0, 1, 2].map((i) => html`<label class="f">${i + 1}. plass<textarea rows="3" id="p-${c.id}-${i}" name="prize_${c.id}_${i}" maxlength="400">${prizeParts(s.prizes[c.id][i]).map(slashSponsor).join("\n")}</textarea></label>`)}</section>`)}</div>
   <div class="acts"><button type="submit" class="btn main">Lagre premiene</button></div>
  </form>
  ${renderSponsors(s)}`, msg, info);
}

export function renderAdminPublish({ settings, githubReady, notDone, info }) {
  const options = [["winners", "Vinnere og premier"], ["scores", "Full poengtabell"], ["jury", "Juryene og medlemmene"], ["images", "Innsendte bilder"], ["videos", "Videoer"], ["rules", "Reglene"]];
  return adminPage("/admin/publiser", html`
  <div class="panel">
   <h3 aria-level="2">Publiser på hpgt.com</h3>
   <p class="stat">Resultatene blir en side under Klubben → Konkurranser på hpgt.com, med bildene skalert ned og uten posisjon og andre opplysninger fra kameraet. Tekst som er skrevet i Pages CMS, som innledningen og sponsorene, blir stående. «Send til hpgt.com» sender siden til godkjenning, og den vises når en med tilgang til nettsiden har godkjent den.</p>
   ${notDone.length ? html`<div class="banner bad" role="alert">Kåringen er ikke ferdig i: ${notDone.join(", ")}. De kategoriene står uten resultater.</div>` : ""}
   <form id="publish-form" data-github="${githubReady ? "1" : "0"}" data-year="${settings.year}" method="get" action="/admin/publiser/visning" target="_blank">
    <fieldset class="form choices"><legend class="stat">Ta med</legend>
     ${options.map(([k, l]) => html`<label class="inh"><input type="checkbox" name="include" value="${k}" checked><span>${l}</span></label>`)}
    </fieldset>
    <div class="acts"><button type="submit" id="publish-preview" class="btn">Forhåndsvis siden</button><button type="button" id="publish-pr" class="btn main"${githubReady ? "" : html` disabled`}>Send til hpgt.com</button></div>
   </form>
   ${githubReady ? "" : html`<p class="n">Sendingen er ikke satt opp (GitHub-appen «HPGT Competition»). Last ned pakken under, og gi den til en som har tilgang til nettsiden.</p>`}
   <p class="msg" id="publish-status" role="status"></p>
   <details>
    <summary class="stat">For den som drifter nettsiden</summary>
    <p class="stat">Siden blir src/content/pages/konkurranser/${settings.year}.md i hpgt-web, og «Send til hpgt.com» lager en pull request med siden og bildene. Pakken har de samme filene med samme stier, til å legge inn for hånd.</p>
    <div class="acts"><button type="button" id="publish-zip" class="btn">Last ned pakke</button></div>
    <pre id="publish-preview-text" class="preview" tabindex="0"></pre>
   </details>
  </div>
  <script type="module" src="/assets/js/publish.js"></script>`, null, info);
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

export function renderAdminYear({ settings, wiped, due, deletionDate, msg, info }) {
  return adminPage("/admin/aar", html`
  <div class="grid2">
   <div class="panel">
    <h3 aria-level="2">Sikkerhetskopi</h3>
    <p class="stat">Alle data unntatt innlogginger, som JSON. Filene i R2 er ikke med. Kopien inneholder personopplysninger og lagres i klubbens Google Drive, ikke på egen PC.</p>
    <div class="acts"><a class="btn main" href="/admin/sikkerhetskopi">Last ned sikkerhetskopi</a></div>
    <form method="post" action="/admin/gjenopprett" enctype="multipart/form-data">
     <label class="f">Sikkerhetskopi (JSON)<input id="backup-file" name="file" type="file" accept="application/json,.json" required></label>
     <div class="acts"><button type="submit" class="btn">Gjenopprett</button></div>
    </form>
    <p class="n">Gjenoppretting går bare inn i en tom database. For å gå tilbake i tid brukes D1 Time Travel (docs/operations.md).</p>
   </div>
   <div class="panel">
    <h3 aria-level="2">Personopplysninger</h3>
    ${wiped
      ? html`<p class="stat">Slettet ${wiped.slice(0, 10)}.</p>`
      : html`<p class="stat">Slettes automatisk ${deletionDate} (${settings.deleteAfterDays} dager etter kåringen): e-postadresser, innlogginger, stemmelogg og originalfiler. Navn og resultater blir stående.${due ? " Fristen er passert." : ""}</p>
       <form method="post" action="/admin/slett">
        <label class="f">Skriv SLETT for å slette nå<input type="text" id="confirm-delete" name="confirm" autocomplete="off" required pattern="SLETT"></label>
        <div class="acts"><button type="submit" class="btn">Slett personopplysninger</button></div>
       </form>`}
   </div>
  </div>
  <div class="panel">
   <h3 aria-level="2">Nullstilling og ny sesong</h3>
   <p class="stat">Sletter bidrag, juryer, stemmer og kåringen, og flytter datoene ett år fram. Loggen blir stående. Krever at personopplysningene er slettet og at resultatene er publisert.</p>
   <form method="post" action="/admin/nullstill">
    <label class="f">Skriv NULLSTILL for å fortsette<input type="text" id="confirm-reset" name="confirm" autocomplete="off" required pattern="NULLSTILL"${wiped ? "" : html` disabled`}></label>
    <div class="acts"><button type="submit" class="btn main"${wiped ? "" : html` disabled`}>Nullstill til ${settings.year + 1}</button></div>
   </form>
  </div>`, msg, info);
}

// Oversikten (/admin) og «Brukere og tilgang» (/admin/tilgang), med innholdet fra src/pages/arr.js
export function renderAdminHome(data, info) {
  return adminPage("/admin", renderAdminOverview(data), null, info);
}
export function renderAdminMore(info) {
  return adminPage("/admin/mer", renderMore(info?.nav?.areas), null, info);
}
export function renderAdminTilgang({ groups, owners, admins, candidates, me, msg = null }, info) {
  return adminPage("/admin/tilgang", renderAdminAccess({ groups, owners, admins, candidates, me }), msg, info);
}

// Kontakter for jury og sponsorer: oversikten først, så ett kort per kontakt for å endre. Bare i databasen.
function contactFields(prefix, c = {}) {
  const opt = (map, cur) => Object.entries(map).map(([v, l]) => html`<option value="${v}"${v === cur ? html` selected` : ""}>${l}</option>`);
  return html`<div class="form">
   <label class="f">Type<select id="${prefix}-kind" name="kind">${opt(CONTACT_KINDS, c.kind ?? "jury")}</select></label>
   <label class="f">Status<select id="${prefix}-status" name="status">${opt(CONTACT_STATUS, c.status ?? "planlagt")}</select></label>
   <label class="f">Hvem (organisasjon eller person)<input id="${prefix}-name" name="name" value="${c.name ?? ""}" maxlength="120" required></label>
   <label class="f">Kontaktperson<input id="${prefix}-person" name="person" value="${c.person ?? ""}" maxlength="120"></label>
   <label class="f">E-post<input id="${prefix}-email" name="email" type="email" value="${c.email ?? ""}" maxlength="254"></label>
   <label class="f full">Bidrar med (premie, beløp eller annet)<input id="${prefix}-offer" name="offer" value="${c.offer ?? ""}" maxlength="300" placeholder="For eksempel: 3 sekker og 3 bøker (264 euro)"></label>
   <label class="f full">Notat<textarea id="${prefix}-note" name="note" rows="2" maxlength="1000">${c.note ?? ""}</textarea></label>
  </div>`;
}

// Filtrene i kontaktlisten: type og status, fra adressen (?type=sponsor&vis=ja)
export const CONTACT_FILTERS = {
  ja: ["Ja", (c) => c.status === "ja"],
  venter: ["Venter på svar", (c) => c.status === "sendt"],
  ikke: ["Ikke spurt", (c) => c.status === "planlagt"],
  nei: ["Nei", (c) => c.status === "nei" || c.status === "ingen"],
};
// Sorteringen i kontaktlisten (?sort=). Standard er status: de som har sagt ja øverst, så de som ikke har svart, de
// som ikke er spurt, og nei til slutt. Datoene sorteres med den nyeste først, og de uten dato sist.
const byName = (a, b) => String(a.name).localeCompare(String(b.name), "nb");
const STATUS_ORDER = { ja: 0, sendt: 1, planlagt: 2, ingen: 3, nei: 4 };
const byDate = (col) => (a, b) => (b[col] ?? "").localeCompare(a[col] ?? "") || byName(a, b);
export const CONTACT_SORTS = {
  navn: ["Hvem", byName],
  type: ["Type", (a, b) => String(a.kind).localeCompare(String(b.kind)) || byName(a, b)],
  status: ["Status", (a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || byName(a, b)],
  spurt: ["Spurt", byDate("sent_at")],
  svar: ["Svar", byDate("replied_at")],
  logo: ["Logo", byDate("logo_at")],
  avtalt: ["Premie avtalt", byDate("prize_agreed_at")],
  mottatt: ["Premie mottatt", byDate("prize_received_at")],
};
const STATUS_BADGE = { planlagt: ["Ikke spurt", ""], sendt: ["Venter på svar", "wait"], ja: ["Ja", "ok"], nei: ["Nei", "bad"], ingen: ["Ikke svart", "bad"] };

// Kontakter for jury og sponsorer: én kompakt tabell med status, haker og datoer, filter øverst, og skjemaet for én
// kontakt når «Endre» er trykket. Bare i databasen.
export function renderAdminContacts({ contacts, msg = null, filter = {}, edit = null }, info) {
  const type = Object.hasOwn(CONTACT_KINDS, filter.type) ? filter.type : "";
  const vis = Object.hasOwn(CONTACT_FILTERS, filter.vis) ? filter.vis : "";
  const sort = Object.hasOwn(CONTACT_SORTS, filter.sort) && filter.sort !== "status" ? filter.sort : "";
  const qs = (t, v, extra = "", s = sort) => {
    const q = new URLSearchParams();
    if (t) q.set("type", t);
    if (v) q.set("vis", v);
    if (s) q.set("sort", s);
    const str = q.toString();
    return `/admin/kontakter${str || extra ? "?" : ""}${str}${str && extra ? "&" : ""}${extra}`;
  };
  const here = qs(type, vis);
  const day = (iso) => (iso ? shortDate(iso).replace(/ kl\. .*$/, "") : "");
  const ofType = contacts.filter((c) => !type || c.kind === type);
  const sorted = ofType.filter((c) => !vis || CONTACT_FILTERS[vis][1](c)).sort(CONTACT_SORTS[sort || "status"][1]);
  // Uten statusfilter står de som har sagt nei (eller ikke svart) i en sammenfoldet liste under tabellen, så tabellen
  // viser dem som fortsatt er aktuelle. Filteret «Nei» viser dem i tabellen.
  const isNo = CONTACT_FILTERS.nei[1];
  const shown = vis ? sorted : sorted.filter((c) => !isNo(c));
  const declined = vis ? [] : sorted.filter(isNo);
  // Kolonneoverskriftene er lenker som sorterer på kolonnen. Den aktive har aria-sort.
  const th = (key) => {
    const on = (sort || "status") === key;
    const dir = key === "navn" || key === "type" || key === "status" ? "ascending" : "descending";
    return html`<th scope="col"${on ? html` aria-sort="${dir}"` : ""}><a class="srt${on ? " on" : ""}" href="${qs(type, vis, "", key === "status" ? "" : key)}">${CONTACT_SORTS[key][0]}${on ? html`<span aria-hidden="true"> ▾</span>` : ""}</a></th>`;
  };
  // Én liten knapp per hake: ✓ og datoen når den er krysset av, ○ ellers. «–» der haken ikke gjelder typen.
  const tick = (c, step, at, text = "") => {
    const def = CONTACT_STEPS[step];
    if (!def.kinds.includes(c.kind)) return html`<span class="n" aria-hidden="true">–</span>`;
    const done = stepDone(c, step);
    return html`<form method="post" action="/admin/kontakter/${c.id}/hake${here.slice("/admin/kontakter".length)}" class="tick"><input type="hidden" name="step" value="${step}"><input type="hidden" name="on" value="${done ? "0" : "1"}"><button type="submit" class="tk${done ? " on" : ""}${text ? ` ${step}` : ""}" aria-pressed="${done ? "true" : "false"}"${at ? html` title="${shortDate(at)}"` : ""}><span aria-hidden="true">${done ? "✓" : text || "○"}${done && text ? ` ${text}` : ""}${done && at ? html` <span class="d">${day(at)}</span>` : ""}</span><span class="sr">${def.label}: ${c.name}${done && at ? `, ${day(at)}` : ""}</span></button></form>`;
  };
  const chip = (href, label, n, on) => html`<a class="chip${on ? " on" : ""}" href="${href}"${on ? html` aria-current="true"` : ""}>${label} <span>${String(n)}</span></a>`;
  const editing = edit ? contacts.find((c) => c.id === edit) : null;
  const sponsors = contacts.filter((c) => c.kind === "sponsor");
  const row = (c) => {
     const [label, cls] = STATUS_BADGE[c.status] ?? [c.status, ""];
     return html`<tr id="k-${c.id}"${editing?.id === c.id ? html` class="sel"` : ""}><td class="cwho"><b>${c.name}</b>${c.person || c.email ? html`<span class="n">${[c.person, c.email].filter(Boolean).join(" · ")}</span>` : ""}${c.offer ? html`<span class="offer"><span class="ol">Bidrar med:</span> ${c.offer}</span>` : ""}${c.note ? html`<span class="note" title="${c.note}">${c.note}</span>` : ""}</td><td data-l="Type">${CONTACT_KINDS[c.kind]}</td><td data-l="Status"><span class="st${cls ? ` ${cls}` : ""}">${label}</span></td><td data-l="Spurt">${tick(c, "spurt", c.sent_at)}</td><td data-l="Svar"><div class="ans">${tick(c, "ja", c.status === "ja" && c.replied_at, "Ja")}${tick(c, "nei", c.status === "nei" && c.replied_at, "Nei")}</div></td>${CONTACT_STEPS.logo.kinds.includes(c.kind) ? html`<td data-l="Logo">${tick(c, "logo", c.logo_at)}</td>` : html`<td class="na">${tick(c, "logo", c.logo_at)}</td>`}${c.kind === "sponsor" ? html`<td data-l="Premie avtalt">${tick(c, "avtalt", c.prize_agreed_at)}</td><td data-l="Premie mottatt">${tick(c, "mottatt", c.prize_received_at)}</td>` : html`<td class="na">${tick(c, "avtalt", c.prize_agreed_at)}</td><td class="na">${tick(c, "mottatt", c.prize_received_at)}</td>`}<td class="ed"><a href="${qs(type, vis, `endre=${c.id}`)}#endre"><span aria-hidden="true">Endre</span><span class="sr">Endre ${c.name}</span></a></td></tr>`;
   };
  const head = html`<thead><tr>${["navn", "type", "status", "spurt", "svar", "logo", "avtalt", "mottatt"].map(th)}<th scope="col"><span class="sr">Endre</span></th></tr></thead>`;
  return adminPage("/admin/kontakter", html`
  <div class="panel ctop">
   <p class="stat">Hvem dere spør som jury og sponsor. Trykk på en hake for å krysse den av, og trykk igjen for å fjerne den. Datoen settes når dere krysser av. Det sponsorene bidrar med, skrives inn under «Endre». Trykk på en kolonneoverskrift for å sortere. Bare administratorer ser kontaktene, og endringene står i loggen.</p>
   ${sponsors.length ? html`<p class="csum"><b>Sponsorer:</b> ${String(sponsors.filter((c) => c.status === "ja").length)} har sagt ja · logo fra ${String(sponsors.filter((c) => c.logo_at).length)} · ${String(sponsors.filter((c) => c.prize_received_at).length)} premier mottatt · ${String(sponsors.filter((c) => c.status === "sendt").length)} venter på svar</p>` : ""}
   <nav class="chips" aria-label="Type">${chip(qs("", vis), "Alle", contacts.length, !type)}${Object.entries(CONTACT_KINDS).map(([k, l]) => chip(qs(k, vis), l, contacts.filter((c) => c.kind === k).length, type === k))}</nav>
   <nav class="chips" aria-label="Status">${chip(qs(type, ""), "Alle", ofType.length, !vis)}${Object.entries(CONTACT_FILTERS).map(([k, [l, f]]) => chip(qs(type, k), l, ofType.filter(f).length, vis === k))}</nav>
  </div>
  ${editing ? html`<div class="panel" id="endre">
   <form method="post" action="/admin/kontakter/${editing.id}${here.slice("/admin/kontakter".length)}" class="gform" aria-label="Endre ${editing.name}">
    <h3 aria-level="2">Endre ${editing.name}</h3>
    ${contactFields(`c-${editing.id}`, editing)}
    <div class="acts"><button type="submit" class="btn main">Lagre</button><a class="btn" href="${here}#k-${editing.id}">Avbryt</a></div>
   </form>
   <p class="n">Sist endret ${shortDate(editing.updated_at)} av ${editing.updated_by}</p>
   <form method="post" action="/admin/kontakter/${editing.id}/slett${here.slice("/admin/kontakter".length)}"><button type="submit" class="btn sm" aria-label="Slett ${editing.name}">Slett kontakten</button></form>
  </div>` : ""}
  <div class="panel">
   ${shown.length ? html`<div class="scroll" tabindex="0" role="region" aria-label="Kontakter"><table class="ctab">${head}<tbody>${shown.map(row)}</tbody></table></div>` : html`<p class="n">${contacts.length ? (declined.length ? "Alle her har sagt nei eller ikke svart." : "Ingen kontakter med dette filteret.") : "Ingen kontakter ennå."}</p>`}
   ${declined.length ? html`<details class="cno"${editing && declined.includes(editing) ? html` open` : ""}><summary>Sagt nei eller ikke svart (${String(declined.length)})</summary>
    <div class="scroll" tabindex="0" role="region" aria-label="Sagt nei eller ikke svart"><table class="ctab">${head}<tbody>${declined.map(row)}</tbody></table></div>
   </details>` : ""}
  </div>
  <details class="panel addc"${contacts.length ? "" : html` open`}><summary><h3 aria-level="2">Ny kontakt</h3></summary>
   <form method="post" action="/admin/kontakter" class="gform" id="aAddContact" aria-label="Ny kontakt">
    ${contactFields("new")}
    <div class="acts"><button type="submit" class="btn main">Legg til kontakten</button></div>
   </form>
  </details>`, msg, info);
}
