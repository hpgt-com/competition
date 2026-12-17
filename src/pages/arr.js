// Arrangørsidene (Admin og Kåring): menyen til venstre på PC og nederst på mobil, overskriften med fasen og
// oversikten på /admin. Samme elementer og klasser som i reference/prototype.html (#aSide, #aNav, #aMore, .atop, .aov).
import { html } from "./html.js";
import { CATEGORIES, formatDate } from "../settings.js";
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
import { osloToUtc, TEST_PHASES, utcToOslo } from "../time.js";
import { AREAS, ALL_AREAS, PRESETS, presetName } from "../access.js";

const icon = (d) => html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
// Lages første gang de brukes: arr.js og html.js importerer hverandre, så html`` kan ikke kalles når modulen lastes
let icons = null;
const iconSet = () => (icons ??= {
  home: icon(html`<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>`),
  inbox: icon(html`<path d="M4 4h16v16H4z"/><path d="M4 14h4l2 3h4l2-3h4"/>`),
  jury: icon(html`<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 20c0-2.4 1.1-4.4 3-5.3 1.9.9 3 2.9 3 5.3"/>`),
  trophy: icon(html`<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>`),
  screen: icon(html`<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>`),
  phone: icon(html`<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>`),
  globe: icon(html`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>`),
  sliders: icon(html`<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>`),
  key: icon(html`<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>`),
  archive: icon(html`<path d="M3 4h18v5H3z"/><path d="M5 9v11h14V9M10 13h4"/>`),
  list: icon(html`<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>`),
  mail: icon(html`<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 7l9 6 9-6"/>`),
  menu: icon(html`<path d="M4 7h16M4 12h16M4 17h16"/>`),
  out: icon(html`<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>`),
  up: icon(html`<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>`),
  star: icon(html`<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>`),
  more: icon(html`<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>`),
});

// Sidene i menyen: adresse, nøkkel som i prototypen (#admin-…), gruppen i menyen og tittel. Sidene under «Mer»
// (oppsettet) markerer «Mer» i menyen, som i den klikkbare prototypen (reference/design-2027).
export const ARR_PAGES = {
  "/admin": { key: "admin", title: "Oversikt" },
  "/admin/bidrag": { key: "admin-bidrag", title: "Bidrag", group: "1 · INNSENDING" },
  "/admin/jury": { key: "admin-jury", title: "Jury", group: "2 · JURY" },
  "/kontroll": { key: "kontroll", title: "Kåring", group: "3 · KÅRING" },
  "/admin/publiser": { key: "admin-publiser", title: "Publiser på hpgt.com", group: "4 · ETTERPÅ" },
  "/admin/mer": { key: "admin-mer", title: "Mer" },
  "/admin/innstillinger": { key: "admin-innstillinger", title: "Innstillinger", more: true },
  "/admin/tilgang": { key: "admin-tilgang", title: "Brukere og tilgang", more: true },
  "/admin/kontakter": { key: "admin-kontakter", title: "Kontakter", more: true },
  "/admin/premier": { key: "admin-premier", title: "Premier", more: true },
  "/admin/medlemmer": { key: "admin-medlemmer", title: "Medlemsliste", more: true },
  "/admin/aar": { key: "admin-aaret", title: "Sikkerhetskopi og nytt år", more: true },
  "/admin/logg": { key: "admin-logg", title: "Logg", more: true },
};
// Listen på «Mer»: side, ikon, tittel, forklaring og delen av admin siden hører til (src/worker/admins.js)
export const MORE_PAGES = [
  ["/admin/innstillinger", "sliders", "Innstillinger", "Frister, kategorier og vekter", "oppsett"],
  ["/admin/tilgang", "key", "Brukere og tilgang", "Hvem som har tilgang til hva", "oppsett"],
  ["/admin/kontakter", "mail", "Kontakter", "Jury og sponsorer", "oppsett"],
  ["/admin/premier", "star", "Premier", "Premiene for hver plass i hver kategori, og sponsorene", "oppsett"],
  ["/admin/medlemmer", "jury", "Medlemsliste", "Fra KlubbAdmin, for å sjekke at innsenderne er medlemmer", "oppsett"],
  ["/admin/aar", "archive", "Sikkerhetskopi og nytt år", "Last ned alt, og slett persondata", "data"],
  ["/admin/logg", "list", "Logg", "Alt som er endret, og av hvem", "data"],
];
export const arrIcon = (name) => iconSet()[name];
const NEW_WINDOW = () => html` target="_blank" rel="noopener"`;

// Menyen, som .anav i prototypen: til venstre på PC (med gruppene), smal på nettbrett og nederst på mobil.
// counts: { pending, groups, delivered, areas }. Menyen viser bare delene av admin personen har tilgang til.
export function arrNav(current, { pending = 0, groups = 0, delivered = 0, areas = ALL_AREAS } = {}) {
  const has = (a) => areas.includes(a);
  const I = iconSet();
  const curKey = ARR_PAGES[current]?.more ? "admin-mer" : ARR_PAGES[current]?.key;
  const it = (path, ico, label, extra = "", opts = {}) => {
    const key = ARR_PAGES[path].key;
    return html`<a class="it" href="${path}" data-a="${key}"${opts.mer ? html` data-v="mer"` : ""}${opts.hm ? html` data-hm` : ""}${key === curKey ? html` aria-current="page"` : ""}>${ico}${opts.long ? html`<span class="t s1">${label}</span><span class="t s2">${opts.long}</span>` : html`<span class="t">${label}</span>`}${extra}</a>`;
  };
  const sub = (href, label) => html`<a class="sub" href="${href}"${NEW_WINDOW()}>${label}</a>`;
  const grp = (t) => html`<span class="grp-t">${t}</span>`;
  const bid = html`<span class="cnt" id="aBidCnt"${pending ? "" : html` hidden`}>${pending ? String(pending) : ""}</span>`;
  return html`<nav class="anav" id="aSide" aria-label="Arrangør"><div class="brand"><a class="logo" href="/admin"><span>HPGT</span><span>Arrangør</span></a></div><div class="list">
 ${has("oppsett") ? it("/admin", I.home, "Oversikt") : ""}
 ${has("bidrag") ? html`${grp("1 · INNSENDING")}${it("/admin/bidrag", I.inbox, "Bidrag", bid)}` : ""}
 ${has("jury") ? html`${grp("2 · JURY")}${it("/admin/jury", I.jury, "Jury")}` : ""}
 ${has("karing") ? html`${grp("3 · KÅRING")}${it("/kontroll", I.trophy, "Kåring")}${sub("/skjerm", "Storskjerm ↗")}${sub("/stem", "Stem i salen ↗")}` : ""}
 ${has("publiser") ? html`${grp("4 · ETTERPÅ")}${it("/admin/publiser", I.globe, "Publiser", "", { hm: true, long: "Publiser på hpgt.com" })}` : ""}
 ${has("oppsett") || has("data") ? it("/admin/mer", I.more, "Mer", html`<span class="more-l">Oppsett, tilgang, logg</span><span class="chev" aria-hidden="true">›</span>`, { mer: true }) : ""}
 </div></nav>`;
}

// «Mer»: resten av sidene i Admin, som visningen admin-mer i prototypen
export function renderMore(areas = ALL_AREAS) {
  const I = iconSet();
  return html`<div class="mer">${MORE_PAGES.filter((p) => areas.includes(p[4])).map(([href, ico, t, d]) => html`<a class="mbtn" href="${href}">${I[ico]}<span><b>${t}</b><small>${d}</small></span></a>`)}</div>`;
}

// Fasen konkurransen er i, som arrPhase() i prototypen. phases: fasen i kåringen per kategori.
export function arrPhase(settings, phases, now) {
  const ph = CATEGORIES.map((c) => phases[c.id] ?? "ready");
  if (ph.every((p) => p === "done")) return "pub";
  if (ph.some((p) => p !== "ready")) return "kaaring";
  if (now < osloToUtc(settings.deadline)) return "inn";
  if (now < osloToUtc(settings.webTo)) return "jury";
  return "kaaring";
}

export function phaseChip(settings, phase) {
  const text = { inn: "Innsendingen er åpen", jury: "Jury og nettstemming", kaaring: "Kåringen", pub: "Alle kategorier er kåret" }[phase];
  return html`<span class="chip achip ${phase}" id="aPhase"><i></i><span>${text}</span></span>`;
}

// Overskriften på arrangørsidene, som .ah i prototypen: gruppen i menyen (eller «Mer ›»), tittelen og fasen
export function arrTop(path, info, actions = "") {
  const p = ARR_PAGES[path] ?? {};
  const title = p.title ?? "";
  const test = info?.settings?.testPhase ? TEST_PHASES.find(([id]) => id === info.settings.testPhase)?.[1] : null;
  const crumb = p.group ? html`<span class="k" id="aCrumb">${p.group}</span>` : p.more ? html`<span class="k" id="aCrumb"><a href="/admin/mer">Mer</a> ›</span>` : "";
  return html`<div class="ah"><div>${crumb}<h1 id="aTitle">${title}</h1></div>${actions}${info && path === "/admin" ? phaseChip(info.settings, info.phase) : ""}</div>${test ? html`
  <div class="banner" role="status" id="aTestBanner">Testfase: ${test}. Appen later som det er ${formatDate(utcToOslo(info.now))}. <a href="/admin/innstillinger#aTestPhase">Endre testfasen</a></div>` : ""}`;
}

// Kort dato i fasene, som i prototypen: «15. okt.», og «27. november» når måneden er kort
const SHORT = ["jan.", "feb.", "mars", "april", "mai", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "des."];
const shortDay = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return m ? `${Number(m[3])}. ${SHORT[Number(m[2]) - 1]}` : value ?? "";
};

const PHASES = [["inn", "Innsending"], ["jury", "Jury og nettstemming"], ["kaaring", "Kåring"], ["pub", "Publisering"]];

// Oversikten på /admin, som visningen «Oversikt» i prototypen: fasene, neste steg, sjekklisten for fasen og tallene.
// data: { settings, phases, phase, now, pendingBy, approvedBy, groups: [{ name, delivered }], members }
export function renderAdminOverview(data) {
  const { settings: s, phases, phase, now, pendingBy, approvedBy, groups, members = 0, webVotes = 0 } = data;
  const idx = PHASES.findIndex(([k]) => k === phase);
  const when = { inn: shortDay(s.deadline), jury: `${shortDay(s.webFrom)}–${shortDay(s.webTo)}`, kaaring: s.eventText ? cap(s.eventText) : formatDate(s.eventDate).replace(/ \d{4}$/, ""), pub: "Etter kåringen" };
  const pending = CATEGORIES.reduce((n, c) => n + (pendingBy[c.id] ?? 0), 0);
  const delivered = groups.filter((g) => g.delivered).length;
  const allDelivered = groups.length > 0 && delivered === groups.length;
  const done = CATEGORIES.filter((c) => phases[c.id] === "done");
  const inProgress = CATEGORIES.find((k) => !["ready", "done"].includes(phases[k.id] ?? "ready"));
  const next =
    phase === "inn" ? (pending
      ? { h: `${pending} bidrag venter på godkjenning`, p: members ? "Innsenderen er ikke i medlemslisten, eller er meldt inn for sent. Slå dem opp i Min idrett og godkjenn for hånd." : "Last opp medlemslisten fra KlubbAdmin, så godkjennes bidrag fra medlemmer automatisk.", b: "Gå gjennom bidragene", to: "/admin/bidrag" }
      : { h: "Alle bidrag er behandlet", p: `Når fristen er ute ${formatDate(s.deadline)}, starter jury og nettstemming.`, b: "Se bidragene", to: "/admin/bidrag" })
    : phase === "jury" ? (allDelivered
      ? { h: "Juryen har levert", p: "Alt er klart til kåringen. Åpne storskjermen på projektoren og fjernkontrollen på mobilen.", b: "Gå til kåringen", to: "/kontroll" }
      : { h: groups.length ? `${groups.length - delivered} av ${groups.length} jurygrupper har ikke levert` : "Ingen jurygrupper ennå", p: `Juryen har frist ${formatDate(s.webTo)}. Nettstemmingen er åpen samtidig.`, b: "Se juryen", to: "/admin/jury" })
    : phase === "kaaring" ? { h: inProgress ? `Kåringen pågår i ${inProgress.name.toLowerCase()}` : `Kåringen: ${done.length} av 3 kategorier ferdig`, p: "Fortsett der dere slapp. Storskjermen og fjernkontrollen følger hverandre.", b: "Gå til kåringen", to: "/kontroll" }
    : { h: "Alle kategoriene er kåret", p: "Publiser resultatene på hpgt.com. Ta en sikkerhetskopi, og slett persondata når sesongen er over.", b: "Publiser", to: "/admin/publiser" };
  const todo = {
    inn: [[true, "Innstillinger og frister", "Endre", "/admin/innstillinger"], [members > 0, members ? "Medlemslisten er lastet opp" : "Last opp medlemslisten fra KlubbAdmin", members ? "Se" : "Gjør nå", "/admin/medlemmer"], [groups.length > 0, groups.length ? "Juryen er satt opp" : "Sett opp juryen", "Se jury", "/admin/jury"], [!pending, pending ? `Godkjenn ${pending} bidrag` : "Alle bidrag er behandlet", pending ? "Gjør nå" : "Se", "/admin/bidrag"]],
    jury: [[!pending, pending ? `Godkjenn ${pending} bidrag` : "Alle bidrag behandlet", "Se", "/admin/bidrag"], [allDelivered, allDelivered ? "Juryen har levert" : `${groups.length - delivered} jurygrupper har ikke levert`, "Se jury", "/admin/jury"], [false, "Test storskjermen på projektoren", "Åpne", "/skjerm"]],
    kaaring: [[allDelivered, "Juryens poeng er levert", "Se", "/admin/jury"], ...CATEGORIES.map((c) => [phases[c.id] === "done", `Kår ${c.name.toLowerCase()}`, phases[c.id] === "done" ? "Ferdig" : "Start", "/kontroll"])],
    pub: [[true, "Alle kategorier kåret", "Se", "/kontroll"], [false, "Publiser på hpgt.com", "Åpne", "/admin/publiser"], [false, "Ta sikkerhetskopi", "Åpne", "/admin/aar"]],
  }[phase];
  const total = CATEGORIES.reduce((n, c) => n + (approvedBy[c.id] ?? 0), 0);
  const days = Math.ceil((osloToUtc(`${s.eventDate}T18:00`) - now) / 864e5);
  const tiles = [
    [total, `bidrag godkjent (${CATEGORIES.map((c) => `${c.name.toLowerCase()} ${approvedBy[c.id] ?? 0}`).join(", ")})`, ""],
    [pending, "venter på godkjenning", pending ? "hot" : ""],
    [webVotes, "stemmer på nett", ""],
    [days > 0 ? days : days === 0 ? "I dag" : "–", days > 0 ? "dager til kåringen" : days === 0 ? "er kåringen" : "kåringen er holdt", ""],
  ];
  return html`<div class="aov" data-asec="oversikt">
 <ol class="ph" id="oSteps" aria-label="Fasene i konkurransen">${PHASES.map(([k, n], i) => html`<li class="${i === idx ? "on" : i < idx ? "done" : ""}"${i === idx ? html` aria-current="step"` : ""}><div class="pc"><span class="n">${i < idx ? "✓" : String(i + 1)}${i === idx ? " · NÅ" : ""}</span><b>${n}</b><small>${when[k]}</small><span class="pb"><span class="${i < idx ? "w100" : i === idx ? "w60" : "w0"}"></span></span></div></li>`)}</ol>
 <section class="next night" id="oNext"><div><span class="k">NESTE STEG</span><h2>${next.h}</h2><p>${next.p}</p></div><a class="btn main big" href="${next.to}">${next.b}</a></section>
 <div class="g2"><section class="card todo" id="oTodo"><h2>${{ inn: "Før juryen starter", jury: "Før kåringen", kaaring: "På kåringskvelden", pub: "Etter kåringen" }[phase]}</h2><ul>
 ${todo.map(([d, t, l, to]) => html`<li><span class="c ${d ? "y" : "n"}">${d ? "✓" : ""}</span>${d ? html`<span>${t}</span>` : html`<b>${t}</b>`}<a class="link" href="${to}">${l}</a></li>`)}
 </ul></section>
 <section class="tiles" id="oTiles">${tiles.map(([b, t, c]) => html`<div class="card"><b${c ? html` class="${c}"` : ""}>${String(b)}</b><span>${t}</span></div>`)}</section></div>
</div>`;
}

// «Brukere og tilgang»: hvem som er administrator (beslutning 0008), og hva hver rolle kan gjøre. Eierne står i
// oppsettet til Workeren (ADMIN_OWNERS), og bare de kan legge til og fjerne administratorer her.
const AREA_ICONS = { bidrag: "inbox", jury: "jury", karing: "trophy", oppsett: "sliders", publiser: "globe", data: "archive" };
export function renderAdminAccess({ groups, owners = [], admins = [], candidates = [], me = { role: "admin" } }) {
  const isOwner = me.role === "owner";
  const rows = [
    ["Sende inn og endre egne bidrag", "–", "–", "Ja, til fristen"],
    ["Godkjenne og avvise bidrag", "Med Bidrag", "–", "–"],
    ["Gi jurypoeng og begrunnelse", "Nei", "Ja, til gruppen har levert", "–"],
    ["Stemme på nett", "–", "–", "Ja, i perioden, ikke på egne bidrag"],
    ["Endre stemmer eller poeng", "Nei", "Nei", "Nei"],
    ["Lage ny kode for salen", "Med Kåring", "–", "–"],
    ["Styre presentasjon og avsløring", "Med Kåring", "–", "–"],
    ["Se fasit før avsløringen", "Med Kåring", "–", "–"],
    ["Sikkerhetskopi, sletting og nytt år", "Med Sikkerhetskopi og logg", "–", "–"],
    ["Gi og endre tilgang til admin", "Bare eierne", "–", "–"],
  ];
  const presetBtns = (a, i) => html`<div class="pre"><span class="hint">Ferdige oppsett:</span>${PRESETS.map(([n, , d], pi) => html`<span class="tipw"><button type="submit" class="pill" name="preset" value="${n}" aria-pressed="${presetName(a.areas) === n ? "true" : "false"}" aria-describedby="tp${i}-${pi}">${n}</button><span class="tip" role="tooltip" id="tp${i}-${pi}">${d}</span></span>`)}</div>`;
  const desc = (areas) => PRESETS.find(([n]) => n === presetName(areas))?.[2] ?? `Har tilgang til: ${AREAS.filter(([k]) => areas.includes(k)).map(([, t]) => t).join(", ")}.`;
  // Avkrysningene for delene, som små brikker. Hva delen gir tilgang til, står i forklaringen under listen.
  const areaBoxes = (a) => html`<fieldset class="areas"><legend class="sr">Tilgang for ${a.email}</legend>${AREAS.map(([k, t]) => html`<label class="ar"><input type="checkbox" name="areas" value="${k}"${a.areas.includes(k) ? html` checked` : ""}><span>${t}</span></label>`)}</fieldset>`;
  // Delene personen har, som brikker på raden
  const chips = (areas) => html`<span class="achips">${AREAS.filter(([k]) => areas.includes(k)).map(([k, t, d]) => html`<span class="ach" title="${d}">${t}</span>`)}</span>`;
  // Én kompakt rad per person: adressen, rollen og delene. «Endre» folder ut oppsettene, delene og «Fjern» (beslutning
  // 0009: avvik fra prototypen, der hver person var et stort kort, fordi listen tok for mye plass).
  return html`<div class="panel accp" data-asec="tilgang">
   <h3 aria-level="2">Administratorer</h3>
   <p class="stat">Hver person ser bare sine deler av admin, og logger inn på /admin med engangskode på e-post. Eierne har alltid alt. Bare eierne kan gi og endre tilgang, og alle endringer logges. Tilgangen gjelder bare i dette miljøet.</p>
   <ul class="accl">
   ${owners.map((e) => html`<li class="accr"><span class="awho"><b>${e}</b></span><span class="parts"><span class="st ok">Eier</span><span class="achips"><span class="ach">Alt, også tilgangen</span></span></span></li>`)}
   ${admins.map((a, i) => html`<li class="accr" aria-label="${a.email}">
    <span class="awho"><b>${a.email}</b><small>Lagt til ${shortDay(a.added_at)} av ${a.added_by}</small></span>
    <span class="parts"><span class="st">${presetName(a.areas)}</span>${chips(a.areas)}</span>
    ${isOwner ? html`<details class="acced"><summary class="btn sm"><span aria-hidden="true"><span class="o">Endre</span><span class="c">Lukk</span></span><span class="sr">Endre tilgang for ${a.email}</span></summary>
     <form method="post" action="/admin/tilgang/deler" class="accf" aria-label="Tilgang for ${a.email}"><input type="hidden" name="email" value="${a.email}">
      ${presetBtns(a, i)}
      ${areaBoxes(a)}
      <div class="acts"><button type="submit" class="btn sm main">Lagre delene</button><button type="submit" class="btn sm" formaction="/admin/tilgang/fjern" aria-label="Fjern ${a.email} som administrator">Fjern tilgangen</button></div>
     </form>
    </details>` : html`<span class="sr">${desc(a.areas)}</span>`}
   </li>`)}
   </ul>
   <details class="alegend"><summary>Hva delene og oppsettene gir tilgang til</summary>
    <ul>${AREAS.map(([k, t, d]) => html`<li>${iconSet()[AREA_ICONS[k]]}<span><b>${t}</b><small>${d}</small></span></li>`)}<li>${iconSet().key}<span><b>Brukere og tilgang</b><small>Bare eierne kan endre den</small></span></li></ul>
    <p class="n">${PRESETS.map(([n, , d]) => html`<b>${n}:</b> ${d}<br>`)}</p>
   </details>
  </div>
  <div class="panel" data-asec="tilgang">
   ${isOwner ? html`<h3 aria-level="2">Gi en ny person tilgang</h3>
   <form method="post" action="/admin/tilgang" class="form addadm" id="aAddAdmin">
    <label class="f">Registrert bruker<select name="user"><option value="">Velg en deltaker eller et jurymedlem</option>${candidates.map((u) => html`<option value="${u.email}">${u.name ? `${u.name} (${u.email})` : u.email}</option>`)}</select></label>
    <label class="f">Eller en annen e-postadresse<input type="email" name="email" maxlength="254" autocomplete="off"></label>
    <label class="f">Tilgang<select name="preset">${PRESETS.map(([n]) => html`<option value="${n}"${n === "Administrator" ? html` selected` : ""}>${n}</option>`)}</select></label>
    <div class="acts"><button type="submit" class="btn main">Gi tilgang</button></div>
   </form>
   <p class="n">Delene kan justeres etterpå med «Endre». Personen får ingen e-post fra appen: si fra selv at de kan logge inn på /admin med engangskode til adressen.</p>` : html`<p class="n">Du er administrator. Be en av eierne om å gi eller endre tilgang.</p>`}
  </div>
  <div class="panel" data-asec="tilgang">
   <h3 aria-level="2">Jury og deltakere</h3>
   <p class="stat">Juryen logger inn med Google eller lenke på e-post, med e-postadressen som er registrert for jurygruppen under Jury${groups.length ? html` (${groups.map((g) => g.name).join(", ")})` : ""}. Deltakere og de som stemmer på nett, logger inn på samme måte med sin egen e-postadresse.</p>
  </div>
  <div class="panel" data-asec="tilgang">
   <h3 aria-level="2">Hvem kan gjøre hva</h3>
   <div class="scroll" tabindex="0" role="region" aria-label="Hvem kan gjøre hva"><table><thead><tr><th>Handling</th><th>Administrator</th><th>Jury</th><th>Deltaker</th></tr></thead><tbody>
    ${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}
   </tbody></table></div>
   <p class="n">Alle endringer logges med hvem og når. Juryens poeng låses når gruppen leverer, og etter det kan ingen endre dem.</p>
  </div>`;
}
