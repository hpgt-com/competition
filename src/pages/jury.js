// Juryens side (visningen «Jury» i prototypen): én kategori om gangen, med lenke til YouTube eller Instagram som
// hovedvalg og originalfilen ved siden av, poeng 1–10 på fire kriterier, begrunnelse og inhabilitet.
import { html } from "./html.js";
import { linkInfo, linkHtml } from "./show.js";
import { CATEGORIES, formatDate } from "../settings.js";
import { isComplete } from "../worker/jury.js";


// Samme tekster som public/assets/js/jury.js viser etter hver lagring
export const missingText = (missing) => missing
  ? `${missing} ${missing === 1 ? "vurdering" : "vurderinger"} mangler i alle kategorier til sammen. Bidrag merket inhabil teller som ferdige.`
  : "Alle bidrag i alle kategorier er vurdert. Klar til levering.";

export function renderJuryNoGroup(email) {
  return html`<div class="dkwrap" id="v-jury">
  <span class="hint brandline">Jury</span><h1>Juryens poeng</h1>
  <div class="status bad" role="alert">${email} er ikke registrert for en jurygruppe. Logg inn med e-postadressen arrangøren har registrert for gruppen din, eller kontakt arrangøren.</div>
</div>`;
}

// Tidspunkt som i prototypen (fmtDate): «25.11. kl. 19:40», norsk tid
export function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}. kl. ${p.hour}:${p.minute}`;
}

// Visningen «Jury» i prototypen. Feltene lagres når de endres (public/assets/js/jury.js), og navnet velges én gang
// øverst. Uten JavaScript har hvert kort en Lagre-knapp med navnevalget i skjemaet.
export function renderJury({ settings, group, groups, category, entries, scores, missing, locked, member, msg }) {
  const cat = CATEGORIES.find((c) => c.id === category);
  const kind = category;
  const noName = !member;
  const dis = locked || noName;
  const sums = entries.map((e) => {
    const s = scores[e.id] ?? {};
    return s.inhabil || !isComplete(s) ? null : s.c1 + s.c2 + s.c3 + s.c4;
  });
  const memberSelect = (id) => html`<select id="${id}" name="member"${locked ? html` disabled` : ""}><option value="">Velg navnet ditt</option>${(group.members.length ? group.members : ["Jurymedlem"]).map((m) => html`<option${m === member ? html` selected` : ""}>${m}</option>`)}</select>`;
  const delivered = group.deliveredAt ? ` Vurderingen ble levert ${shortDate(group.deliveredAt)} av ${group.deliveredBy} og er låst.` : "";
  return html`<div class="dkwrap" id="v-jury" data-group="${group.id}" data-locked="${locked ? "1" : "0"}">
  <span class="hint brandline">${member ? html`Innlogget som ${member} · ` : ""}Juryen</span><h1>Juryens poeng</h1>
  <div class="status${group.deliveredAt ? " open" : ""}" id="jBanner">Gruppe: <b>${group.name}</b>.${delivered}</div>
  ${msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
  <div id="jBody" class="jbody">
   <div class="card jwho" id="jWho">
    ${groups.length > 1 ? html`<nav class="seg" id="jGroups" aria-label="Jurygrupper">${groups.map((g) => html`<a${g.id === group.id ? html` aria-current="page"` : ""} href="/jury?g=${g.id}&k=${category}">${g.name}</a>`)}</nav>` : ""}
    <label class="f">Hvem fyller ut?${memberSelect("jMember")}</label>
   </div>
   <nav class="seg" id="jTabs" aria-label="Kategorier">${CATEGORIES.filter((c) => group.share[c.id] > 0).map((c) => html`<a${c.id === category ? html` aria-current="page"` : ""} href="/jury?g=${group.id}&k=${c.id}">${c.name}</a>`)}</nav>
   <p class="hint" id="jInfo">${group.deliveredAt ? "Vurderingen er levert og låst. Kontakt arrangøren hvis noe må endres."
     : locked ? `Perioden stengte ${formatDate(settings.webTo)}, og poengene er låst.`
     : noName ? "Velg navnet ditt for å begynne."
     : "Gi 1–10 poeng for hvert kriterium (maks 40) og skriv en kort begrunnelse. Begrunnelsen vises på storskjermen før poengene. Alt lagres med en gang. Kryss av for inhabil hvis du kjenner deltakeren."}</p>
   <div class="jl" id="jList">${kind !== "foto" && entries.length ? html`<p class="hint">Se ${kind === "reels" ? "reelsene på Instagram" : "filmene på YouTube"}, så teller visningene for deltakerne. Sluttfilen er der for å sjekke bildekvaliteten, eller hvis lenken ikke virker.</p>` : ""}${entries.length
     ? entries.map((e, i) => {
       const sc = scores[e.id] ?? {};
       const v = sums[i];
       const d = dis || !!sc.inhabil;
       const file = `/jury/bidrag/${e.id}/fil?g=${group.id}`;
       const link = linkInfo(e.url);
       const sum = sc.inhabil ? html`–<small>Inhabil, teller ikke</small>`
         : v == null ? html`${[sc.c1, sc.c2, sc.c3, sc.c4].reduce((a, b) => a + (b || 0), 0)} / 40<small>Mangler poeng</small>`
         : html`${v} / 40 <span class="st ok">✓ Ferdig</span><small>Plass ${1 + sums.filter((o) => o != null && o > v).length} hos ${group.name}</small>`;
       return html`<form class="card je jcard" method="post" action="/jury/bidrag/${e.id}?g=${group.id}" data-entry="${e.id}">
      <div class="th">${e.file_type.startsWith("image/") ? html`<img src="${file}&vis=1" alt="" loading="lazy">` : html`<span class="vid">${kind === "reels" ? "Reel" : "Film"}</span>`}<a class="zoom" href="${link && kind !== "foto" ? link.url : file}" target="_blank" rel="noopener noreferrer">${link && kind !== "foto" ? `Se på ${link.label} ↗` : "⤢ Se større"}</a></div>
      <div class="jb">
       <div class="jh"><div><h3 aria-level="2">${e.title}</h3><p class="hint">${e.user_name}${kind === "foto" ? html` · ${linkHtml(e.url)}` : html` · <a href="${file}" target="_blank">Sluttfilen</a>`}</p></div><div class="jsum${!sc.inhabil && v == null ? " miss" : ""}" data-sum="${e.id}">${sum}</div></div>
       <div class="crit">${cat.criteria.map((c, k) => html`<label class="f">${c}<input type="number" name="c${k + 1}" min="1" max="10" step="1" inputmode="numeric" value="${sc[`c${k + 1}`] ?? ""}"${d ? html` disabled` : ""}></label>`)}</div>
       <label class="f">Begrunnelse (vises på storskjermen)<textarea name="reason" rows="2" maxlength="220" placeholder="Hva gjør bidraget godt, og hva trekker ned?"${d ? html` disabled` : ""}>${sc.reason ?? ""}</textarea></label>
       <label class="chk"><input type="checkbox" name="inhabil" value="1"${sc.inhabil ? html` checked` : ""}${dis ? html` disabled` : ""}><span>Inhabil for dette bidraget</span></label>
       ${locked ? "" : html`<noscript><div class="wfoot"><label class="f">Navn${memberSelect(`m-${e.id}`)}</label><button type="submit" class="btn">Lagre</button></div></noscript>`}
      </div></form>`;
     })
     : html`<section class="empty"><h2>Ingen bidrag i denne kategorien ennå</h2></section>`}</div>
   <div class="sticky"><form class="card jdel" id="jDeliverP" method="post" action="/jury/lever?g=${group.id}" data-missing="${String(missing)}" data-twostep="Trykk igjen for å levere og låse">
    <span id="jDelStat">${group.deliveredAt ? `Levert ${shortDate(group.deliveredAt)} av ${group.deliveredBy}.`
      : missingText(missing)}</span>
    <input type="hidden" name="member" value="${member}">
    ${group.deliveredAt ? html`<span class="st ok">Levert</span>` : html`<button type="submit" class="btn main" id="jDeliver"${missing || noName || locked ? html` disabled` : ""}>Lever endelig vurdering</button>`}
    <p class="msg" id="jDelMsg" role="status"></p>
   </form></div>
  </div>
</div>
<script type="module" src="/assets/js/jury.js"></script>
<script type="module" src="/assets/js/two-step.js"></script>`;
}
