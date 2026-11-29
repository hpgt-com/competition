// Juryens side (visningen «Jury» i prototypen): én kategori om gangen, med lenke til YouTube eller Instagram som
// hovedvalg og originalfilen ved siden av, poeng 1–10 på fire kriterier, begrunnelse og inhabilitet.
import { html } from "./html.js";
import { linkInfo, linkHtml } from "./show.js";
import { CATEGORIES, formatDate } from "../settings.js";
import { isComplete } from "../worker/jury.js";


export function renderJuryNoGroup(email) {
  return html`<section class="view on" id="v-jury">
 <div class="ctl">
  <div><div class="brand">Jury</div><h1>Juryens poeng</h1></div>
  <div class="banner bad" role="alert">${email} er ikke registrert for en jurygruppe. Logg inn med e-postadressen arrangøren har registrert for gruppen din, eller kontakt arrangøren.</div>
  <form method="post" action="/logg-ut" class="acts"><button type="submit" class="btn">Logg ut</button></form>
 </div>
</section>`;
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
  return html`<section class="view on" id="v-jury" data-group="${group.id}" data-locked="${locked ? "1" : "0"}">
 <div class="ctl">
  <div><div class="brand">Jury</div><h1>Juryens poeng</h1></div>
  <div class="banner" id="jBanner">Åpnet med jurylenken for <b>${group.name}</b>.${delivered}</div>
  ${msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
  <div id="jBody">
   <div class="panel" id="jWho">
    ${groups.length > 1 ? html`<nav class="seg" id="jGroups" aria-label="Jurygrupper">${groups.map((g) => html`<a${g.id === group.id ? html` class="on" aria-current="page"` : ""} href="/jury?g=${g.id}&k=${category}">${g.name}</a>`)}</nav>` : ""}
    <label class="f">Hvem fyller ut?${memberSelect("jMember")}</label>
   </div>
   <nav class="seg" id="jTabs" aria-label="Kategorier">${CATEGORIES.filter((c) => group.share[c.id] > 0).map((c) => html`<a${c.id === category ? html` class="on" aria-current="page"` : ""} href="/jury?g=${group.id}&k=${c.id}">${c.name}</a>`)}</nav>
   <p class="n" id="jInfo">${group.deliveredAt ? "Vurderingen er levert og låst. Kontakt arrangøren hvis noe må endres."
     : locked ? `Perioden stengte ${formatDate(settings.webTo)}, og poengene er låst.`
     : noName ? "Velg navnet ditt for å begynne."
     : "Gi 1–10 poeng per kriterium (maks 40). Begrunnelsen vises på storskjermen. Kryss av for inhabil hvis du kjenner deltakeren, da teller bare de andre juryene for det bidraget."}</p>
   <div class="jlist" id="jList">${kind !== "foto" && entries.length ? html`<p class="stat">Se ${kind === "reels" ? "reelsene på Instagram" : "filmene på YouTube"}, så teller visningene for deltakerne. Originalfilen er der for å sjekke bildekvaliteten, eller hvis lenken ikke virker.</p>` : ""}${entries.length
     ? entries.map((e, i) => {
       const sc = scores[e.id] ?? {};
       const v = sums[i];
       const d = dis || !!sc.inhabil;
       const file = `/jury/bidrag/${e.id}/fil?g=${group.id}`;
       const link = linkInfo(e.url);
       const sum = sc.inhabil ? html`–<small>Inhabil, teller ikke</small>`
         : v == null ? html`${[sc.c1, sc.c2, sc.c3, sc.c4].reduce((a, b) => a + (b || 0), 0)}/40<small>Mangler poeng</small>`
         : html`${v}/40<small>Plass ${1 + sums.filter((o) => o != null && o > v).length} hos ${group.name}</small>`;
       return html`<form class="jcard" method="post" action="/jury/bidrag/${e.id}?g=${group.id}" data-entry="${e.id}"><div class="jtop"><span class="jt">${e.file_type.startsWith("image/") ? html`<img src="${file}&vis=1" alt="" loading="lazy">` : ""}</span><div><h3 aria-level="2">${e.title}</h3>${link && kind !== "foto"
         ? html`<p>${e.user_name}</p><div class="acts"><a class="btn sm main" href="${link.url}" target="_blank" rel="noopener noreferrer">Se på ${link.label} ↗</a><a class="btn sm" href="${file}" target="_blank">Originalfilen</a></div>`
         : html`<p>${e.user_name} · ${linkHtml(e.url)}</p><a class="btn sm" href="${file}" target="_blank">Se bidraget</a>`}</div><div class="jsum${!sc.inhabil && v == null ? " miss" : ""}" data-sum="${e.id}">${sum}</div></div><div class="crit">${cat.criteria.map((c, k) => html`<label>${c}<input type="number" name="c${k + 1}" min="1" max="10" step="1" inputmode="numeric" value="${sc[`c${k + 1}`] ?? ""}"${d ? html` disabled` : ""}></label>`)}</div><label class="f">Begrunnelse (vises på storskjermen)<textarea name="reason" rows="2" maxlength="220"${d ? html` disabled` : ""}>${sc.reason ?? ""}</textarea></label><label class="inh"><input type="checkbox" name="inhabil" value="1"${sc.inhabil ? html` checked` : ""}${dis ? html` disabled` : ""}> Inhabil for dette bidraget</label>${locked ? "" : html`<noscript><div class="acts"><label class="f">Navn${memberSelect(`m-${e.id}`)}</label><button type="submit" class="btn sm">Lagre</button></div></noscript>`}</form>`;
     })
     : html`<p class="n">Ingen bidrag i denne kategorien ennå.</p>`}</div>
   <form class="panel" id="jDeliverP" method="post" action="/jury/lever?g=${group.id}">
    <h3 aria-level="2">Lever endelig vurdering</h3>
    <p class="stat" id="jDelStat">${group.deliveredAt ? `Levert ${shortDate(group.deliveredAt)} av ${group.deliveredBy}.`
      : missing ? `${missing} vurderinger mangler i alle kategorier til sammen. Bidrag merket inhabil teller som ferdige.`
      : "Alle bidrag i alle kategorier er vurdert. Klar til levering."}</p>
    <input type="hidden" name="member" value="${member}">
    <div class="acts"><button type="submit" class="btn main" id="jDeliver"${group.deliveredAt || missing || noName || locked ? html` disabled` : ""}>Lever endelig vurdering</button></div>
    <p class="msg" id="jDelMsg" role="status"></p>
   </form>
   <form method="post" action="/logg-ut" class="acts"><button type="submit" class="btn sm">Logg ut</button></form>
  </div>
 </div>
</section>
<script type="module" src="/assets/js/jury.js"></script>`;
}
