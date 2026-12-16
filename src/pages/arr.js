// Arrangørsidene (Admin og Kåring): menyen til venstre på PC og nederst på mobil, overskriften med fasen og
// oversikten på /admin. Samme elementer og klasser som i reference/prototype.html (#aSide, #aNav, #aMore, .atop, .aov).
import { html } from "./html.js";
import { CATEGORIES, formatDate } from "../settings.js";
import { osloToUtc, TEST_PHASES, utcToOslo } from "../time.js";

const icon = (d) => html`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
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
});

// Sidene i menyen: adresse, nøkkel som i prototypen (#admin-…), ikon og tittel
export const ARR_PAGES = {
  "/admin": { key: "admin", title: "Oversikt" },
  "/admin/bidrag": { key: "admin-bidrag", title: "Bidrag" },
  "/admin/jury": { key: "admin-jury", title: "Jury" },
  "/admin/kontakter": { key: "admin-kontakter", title: "Kontakter" },
  "/admin/medlemmer": { key: "admin-medlemmer", title: "Medlemsliste" },
  "/kontroll": { key: "kontroll", title: "Kåring" },
  "/admin/publiser": { key: "admin-publiser", title: "Publiser på hpgt.com" },
  "/admin/innstillinger": { key: "admin-innstillinger", title: "Innstillinger" },
  "/admin/tilgang": { key: "admin-tilgang", title: "Brukere og tilgang" },
  "/admin/aar": { key: "admin-aaret", title: "Sikkerhetskopi og nytt år" },
  "/admin/logg": { key: "admin-logg", title: "Logg" },
};
const NEW_WINDOW = () => html` target="_blank" rel="noopener"`;

function item(path, ico, label, current, badge = "") {
  const p = ARR_PAGES[path];
  return html`<a href="${path}" data-a="${p.key}"${path === current ? html` aria-current="page"` : ""}>${ico}<span>${label}</span>${badge}</a>`;
}

// Menyen. counts: { pending, groups, delivered }
export function arrNav(current, { pending = 0, groups = 0, delivered = 0 } = {}) {
  const I = iconSet();
  const bid = pending ? html`<span class="cnt" id="aBidCnt">${pending}</span>` : html`<span class="cnt" id="aBidCnt" hidden></span>`;
  const jury = groups ? html`<span class="cnt soft" id="aJuryCnt">${delivered}/${groups}</span>` : html`<span class="cnt soft" id="aJuryCnt" hidden></span>`;
  const sub = (href, ico, label) => html`<a href="${href}" class="subl"${NEW_WINDOW()}>${ico}<span>${label}</span></a>`;
  const setup = (c) => html`<div class="sep"></div><div class="grp">Oppsett</div>
 ${item("/admin/innstillinger", I.sliders, "Innstillinger", c)}
 ${item("/admin/tilgang", I.key, "Brukere og tilgang", c)}
 ${item("/admin/kontakter", I.mail, "Kontakter", c)}
 ${item("/admin/medlemmer", I.jury, "Medlemsliste", c)}
 ${item("/admin/aar", I.archive, "Sikkerhetskopi og nytt år", c)}
 ${item("/admin/logg", I.list, "Logg", c)}`;
  return html`<nav class="side" id="aSide" aria-label="Arrangør">
 <div class="who"><span>Foto- og videokonkurransen</span><b>Arrangør</b></div>
 ${item("/admin", I.home, "Oversikt", current)}
 ${item("/admin/bidrag", I.inbox, "Bidrag", current, bid)}
 ${item("/admin/jury", I.jury, "Jury", current, jury)}
 ${item("/kontroll", I.trophy, "Kåring", current)}
 ${sub("/skjerm", I.screen, "Storskjerm ↗")}
 ${sub("/fjernkontroll", I.phone, "Fjernkontroll ↗")}
 ${item("/admin/publiser", I.globe, "Publiser på hpgt.com", current)}
 ${setup(current)}
 <div class="foot"><a href="/"${NEW_WINDOW()}>${I.out}<span>Den offentlige siden ↗</span></a></div>
</nav>
<nav class="anav" id="aNav" aria-label="Arrangør">
 <a href="/admin" data-a="admin"${current === "/admin" ? html` aria-current="page"` : ""}><i>${I.home}</i>Oversikt</a>
 <a href="/admin/bidrag" data-a="admin-bidrag"${current === "/admin/bidrag" ? html` aria-current="page"` : ""}><i>${I.inbox}</i>Bidrag${pending ? html`<span class="cnt" id="aBidCnt2">${pending}</span>` : html`<span class="cnt" id="aBidCnt2" hidden></span>`}</a>
 <a href="/kontroll" data-a="kontroll"${current === "/kontroll" ? html` aria-current="page"` : ""}><i>${I.trophy}</i>Kåring</a>
 <button type="button" popovertarget="aMore"><i>${I.menu}</i>Mer</button>
</nav>
<div id="aMore" popover class="sheet" aria-label="Flere sider">
 ${item("/admin/jury", I.jury, "Jury", current)}
 ${sub("/skjerm", I.screen, "Storskjerm ↗")}
 ${sub("/fjernkontroll", I.phone, "Fjernkontroll ↗")}
 ${item("/admin/publiser", I.globe, "Publiser på hpgt.com", current)}
 ${setup(current)}
 <div class="sep"></div><a href="/"${NEW_WINDOW()}>${I.out}<span>Den offentlige siden ↗</span></a>
</div>`;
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
  const text = { inn: `Innsending åpen til ${formatDate(settings.deadline)}`, jury: `Jury og nettstemming til ${formatDate(settings.webTo)}`, kaaring: "Kåringen pågår", pub: "Alle kategorier er kåret" }[phase];
  return html`<span class="achip${phase === "kaaring" ? " live" : ""}" id="aPhase"><i></i><span>${text}</span></span>`;
}

// Overskriften på arrangørsidene: «Arrangør» (eller «Arrangør · Side»), tittelen og fasen
export function arrTop(path, info) {
  const title = ARR_PAGES[path]?.title ?? "";
  const test = info?.settings?.testPhase ? TEST_PHASES.find(([id]) => id === info.settings.testPhase)?.[1] : null;
  return html`<div class="atop"><div><div class="brand" id="aCrumb">${path === "/admin" ? "Arrangør" : `Arrangør · ${title}`}</div><h1 id="aTitle">${title}</h1></div>${info ? phaseChip(info.settings, info.phase) : ""}</div>${test ? html`
  <div class="banner" role="status" id="aTestBanner">Testfase: ${test}. Appen later som det er ${formatDate(utcToOslo(info.now))}. <a href="/admin/innstillinger#aTestPhase">Endre testfasen</a></div>` : ""}`;
}

const PHASES = [["inn", "Innsending"], ["jury", "Jury og nettstemming"], ["kaaring", "Kåring"], ["pub", "Publisering"]];

// Oversikten på /admin, som visningen «Oversikt» i prototypen.
// data: { settings, phases, phase, now, pendingBy, approvedBy, groups: [{ name, delivered }] }
export function renderAdminOverview(data) {
  const { settings: s, phases, phase, now, pendingBy, approvedBy, groups } = data;
  const idx = PHASES.findIndex(([k]) => k === phase);
  const when = { inn: `Til ${formatDate(s.deadline)}`, jury: `${formatDate(s.webFrom)}–${formatDate(s.webTo)}`, kaaring: `${formatDate(s.eventDate)} på ${s.eventName}`, pub: "Etter kåringen" };
  const pending = CATEGORIES.reduce((n, c) => n + (pendingBy[c.id] ?? 0), 0);
  const delivered = groups.filter((g) => g.delivered).length;
  const todo = [];
  if (pending) todo.push({ h: "/admin/bidrag", hot: true, b: `${pending} bidrag venter på godkjenning`, s: `${CATEGORIES.filter((c) => pendingBy[c.id]).map((c) => `${pendingBy[c.id]} i ${c.name.toLowerCase()}`).join(", ")}.`, e: "Se bidragene" });
  if (phase === "kaaring") {
    const c = CATEGORIES.find((k) => !["ready", "done"].includes(phases[k.id] ?? "ready")) ?? CATEGORIES.find((k) => phases[k.id] !== "done");
    if (c) todo.push({ h: "/kontroll", hot: true, b: `Kåringen pågår i ${c.name.toLowerCase()}`, s: "Fortsett der dere slapp. Storskjerm og fjernkontroll følger med.", e: "Gå til kåringen" });
  }
  if (phase === "jury" || phase === "kaaring") for (const g of groups.filter((x) => !x.delivered)) todo.push({ h: "/admin/jury", b: `${g.name} har ikke levert`, s: `Fristen er ${formatDate(s.webTo)}.`, e: "Gå til juryen" });
  const noPrize = CATEGORIES.filter((c) => (s.prizes?.[c.id] ?? []).filter(Boolean).length < 3);
  if (noPrize.length) todo.push({ h: "/admin/innstillinger", b: `Premiene mangler i ${noPrize.map((c) => c.name.toLowerCase()).join(" og ")}`, s: "Vises under hver plass på pallen.", e: "Legg inn premier" });
  const done = CATEGORIES.filter((c) => phases[c.id] === "done");
  if (done.length) todo.push({ h: "/admin/publiser", b: `${done.map((c) => c.name).join(" og ")} er kåret, men ikke publisert`, s: "Lag siden på hpgt.com når dere er klare.", e: "Publiser" });
  const total = CATEGORIES.reduce((n, c) => n + (approvedBy[c.id] ?? 0), 0);
  const days = Math.ceil((osloToUtc(`${s.eventDate}T18:00`) - now) / 864e5);
  const tiles = [
    [total, `bidrag godkjent (${CATEGORIES.map((c) => `${c.name.toLowerCase()} ${approvedBy[c.id] ?? 0}`).join(", ")})`],
    [pending, "venter på godkjenning"],
    [groups.length ? `${delivered}/${groups.length}` : "–", "jurygrupper har levert"],
    [days > 0 ? days : days === 0 ? "I dag" : "–", days > 0 ? "dager til kåringen" : days === 0 ? "er kåringen" : "kåringen er holdt"],
  ];
  return html`<div class="aov" data-asec="oversikt">
   <ol class="steps" id="oSteps" aria-label="Fasene i konkurransen">${PHASES.map(([k, n], i) => html`<li${i < idx ? html` class="done"` : i === idx ? html` class="now" aria-current="step"` : ""}><b>${n}</b><span>${when[k]}</span></li>`)}</ol>
   <h2>Neste å gjøre</h2>
   <div class="todo" id="oTodo">${todo.length ? todo.map((t) => html`<a${t.hot ? html` class="hot"` : ""} href="${t.h}"><b>${t.b}</b><span>${t.s}</span><em>${t.e} →</em></a>`) : html`<p class="n">Ingenting venter akkurat nå.</p>`}</div>
   <div class="atiles" id="oTiles">${tiles.map(([b, t]) => html`<div class="atile"><b>${String(b)}</b><span>${t}</span></div>`)}</div>
   <div class="panel"><h3 aria-level="2">Snarveier for kåringskvelden</h3><p class="stat">Storskjerm og fjernkontroll åpner i egne vinduer, så storskjermen kan stå på projektoren og fjernkontrollen på mobilen. Alt følger hverandre.</p>
    <div class="acts"><a class="btn main" href="/kontroll">Gå til kåringen</a><a class="btn tonal" href="/skjerm"${NEW_WINDOW()}>Åpne storskjermen ↗</a><a class="btn tonal" href="/fjernkontroll"${NEW_WINDOW()}>Åpne fjernkontrollen ↗</a></div></div>
  </div>`;
}

// «Brukere og tilgang»: hvem som er administrator (beslutning 0008), og hva hver rolle kan gjøre. Eierne står i
// oppsettet til Workeren (ADMIN_OWNERS), og bare de kan legge til og fjerne administratorer her.
export function renderAdminAccess({ groups, owners = [], admins = [], candidates = [], me = { role: "admin" } }) {
  const isOwner = me.role === "owner";
  const rows = [
    ["Sende inn og endre egne bidrag", "–", "–", "Ja, til fristen"],
    ["Godkjenne og avvise bidrag", "Ja", "–", "–"],
    ["Gi jurypoeng og begrunnelse", "Nei", "Ja, til gruppen har levert", "–"],
    ["Stemme på nett", "–", "–", "Ja, i perioden, ikke på egne bidrag"],
    ["Endre stemmer eller poeng", "Nei", "Nei", "Nei"],
    ["Lage ny kode for salen", "Ja", "–", "–"],
    ["Styre presentasjon og avsløring", "Ja", "–", "–"],
    ["Se fasit før avsløringen", "Ja", "–", "–"],
    ["Sikkerhetskopi, sletting og nytt år", "Ja", "–", "–"],
    ["Legge til og fjerne administratorer", "Bare eierne", "–", "–"],
  ];
  return html`<div class="panel" data-asec="tilgang">
   <h3 aria-level="2">Administratorer</h3>
   <p class="stat">Administratorene (også konferansier) logger inn med engangskode på e-post gjennom Cloudflare Access, og appen slipper bare inn adressene under. Eierne står i oppsettet til appen og kan ikke fjernes her. Bare eierne kan legge til og fjerne administratorer, og alle endringer logges.</p>
   <div class="scroll" tabindex="0" role="region" aria-label="Administratorer"><table><thead><tr><th>E-post</th><th>Rolle</th><th>Lagt til</th><th>Handling</th></tr></thead><tbody>
    ${owners.map((e) => html`<tr><td>${e}</td><td>Eier</td><td>I oppsettet</td><td></td></tr>`)}
    ${admins.map((a) => html`<tr><td>${a.email}</td><td>Administrator</td><td>${a.added_at.slice(0, 10)} av ${a.added_by}</td><td>${isOwner ? html`<form method="post" action="/admin/tilgang/fjern"><input type="hidden" name="email" value="${a.email}"><button type="submit" class="btn sm" aria-label="Fjern ${a.email} som administrator">Fjern</button></form>` : ""}</td></tr>`)}
   </tbody></table></div>
   ${isOwner ? html`<form method="post" action="/admin/tilgang" class="form" id="aAddAdmin">
    <label class="f">Registrert bruker<select name="user"><option value="">Velg en deltaker eller et jurymedlem</option>${candidates.map((u) => html`<option value="${u.email}">${u.name ? `${u.name} (${u.email})` : u.email}</option>`)}</select></label>
    <label class="f">Eller en annen e-postadresse<input type="email" name="email" maxlength="254" autocomplete="off"></label>
    <div class="acts"><button type="submit" class="btn main">Gjør til administrator</button></div>
   </form>
   <p class="n">Den nye administratoren logger inn på /admin med engangskode til adressen. Fjernes noen, mister de tilgangen ved neste forespørsel.</p>` : html`<p class="n">Du er administrator. Be en av eierne om å legge til eller fjerne administratorer.</p>`}
  </div>
  <div class="panel" data-asec="tilgang">
   <h3 aria-level="2">Jury og deltakere</h3>
   <p class="stat">Juryen logger inn med Google eller lenke på e-post, med e-postadressen som er registrert for jurygruppen under Jury${groups.length ? html` (${groups.map((g) => g.name).join(", ")})` : ""}. Deltakere og de som stemmer på nett, logger inn på samme måte med sin egen e-postadresse.</p>
  </div>
  <div class="panel" data-asec="tilgang">
   <h3 aria-level="2">Hvem kan gjøre hva</h3>
   <div class="scroll" tabindex="0" role="region" aria-label="Hvem kan gjøre hva"><table><thead><tr><th>Handling</th><th>Admin</th><th>Jury</th><th>Deltaker</th></tr></thead><tbody>
    ${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}
   </tbody></table></div>
   <p class="n">Alle endringer logges med hvem og når. Juryens poeng låses når gruppen leverer, og etter det kan ingen endre dem.</p>
  </div>`;
}
