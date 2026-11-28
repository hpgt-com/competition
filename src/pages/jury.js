// Juryens side: én kategori om gangen, med lenke til YouTube eller Instagram som hovedvalg og originalfilen ved siden av,
// poeng 1–10 på fire kriterier, begrunnelse og inhabilitet. Hvert bidrag lagres for seg, uten JavaScript.
import { html } from "./html.js";
import { CATEGORIES, formatDate } from "../settings.js";
import { isComplete } from "../worker/jury.js";

const linkLabel = (url) => (/youtu/.test(url) ? "Se på YouTube" : /instagram/.test(url) ? "Se på Instagram" : "Åpne lenken");

export function renderJuryNoGroup(email) {
  return html`<h1>Jury</h1><p class="notice error" role="alert">${email} er ikke registrert for en jurygruppe. Logg inn med
    e-postadressen arrangøren har registrert for gruppen din, eller kontakt arrangøren.</p>
    <form method="post" action="/logg-ut"><button type="submit" class="secondary">Logg ut</button></form>`;
}

export function renderJury({ settings, group, groups, category, entries, scores, missing, locked, member, msg }) {
  const cat = CATEGORIES.find((c) => c.id === category);
  const members = group.members.length ? group.members : [];
  const memberField = (id) => members.length
    ? html`<label for="${id}">Hvem vurderer</label>
      <select id="${id}" name="member" required><option value="">Velg navnet ditt</option>${members.map((m) => html`<option${m === member ? html` selected` : ""}>${m}</option>`)}</select>`
    : html`<label for="${id}">Navnet ditt</label><input id="${id}" name="member" maxlength="80" required value="${member}">`;
  return html`
    <h1>Jury: ${group.name}</h1>
    ${msg ? html`<p class="notice ${msg.kind}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
    ${groups.length > 1 ? html`<p>Du er med i flere grupper: ${groups.map((g) => html`<a href="/jury?g=${g.id}&k=${category}">${g.name}</a> `)}</p>` : ""}
    <p>${group.deliveredAt
      ? html`Vurderingen ble levert ${group.deliveredAt.slice(0, 10)} av ${group.deliveredBy} og er låst.`
      : locked
        ? html`Perioden stengte ${formatDate(settings.webTo)}, og poengene er låst.`
        : html`Gi 1–10 poeng per kriterium (maks 40). Begrunnelsen vises på storskjermen. Kryss av for inhabil hvis du kjenner
          deltakeren, da teller bare de andre juryene for det bidraget. Frist: ${formatDate(settings.webTo)}.`}</p>
    <nav aria-label="Kategorier"><ul class="tabs">${CATEGORIES.filter((c) => group.share[c.id] > 0).map(
      (c) => html`<li><a href="/jury?g=${group.id}&k=${c.id}"${c.id === category ? html` aria-current="page"` : ""}>${c.name}</a></li>`,
    )}</ul></nav>
    <h2>${cat.name}</h2>
    ${category !== "foto" && entries.length ? html`<p>Se ${category === "reels" ? "reelsene på Instagram" : "filmene på YouTube"}, så teller
      visningene for deltakerne. Originalfilen er der for å sjekke kvaliteten, eller hvis lenken ikke virker.</p>` : ""}
    ${entries.length ? "" : html`<p>Ingen godkjente bidrag i denne kategorien ennå.</p>`}
    <ul class="entries">${entries.map((e) => {
      const s = scores[e.id] ?? {};
      const sum = isComplete(s) && !s.inhabil ? s.c1 + s.c2 + s.c3 + s.c4 : null;
      return html`<li id="b-${e.id}">
        <h3>${e.title}</h3>
        <p>${e.user_name}${e.url ? html` · <a href="${e.url}" rel="noopener noreferrer">${linkLabel(e.url)}</a>` : ""}
          · <a href="/jury/bidrag/${e.id}/fil?g=${group.id}">Originalfil</a></p>
        ${e.file_type.startsWith("image/") ? html`<p><img class="entry-image" src="/jury/bidrag/${e.id}/fil?g=${group.id}&vis=1" alt="${e.title}" loading="lazy"></p>` : ""}
        ${e.description ? html`<p>${e.description}</p>` : ""}
        <form method="post" action="/jury/bidrag/${e.id}?g=${group.id}" class="form score">
          <fieldset${locked ? html` disabled` : ""}>
            <legend>Vurdering${s.inhabil ? " (inhabil)" : sum !== null ? `: ${sum} av 40` : isComplete(s) ? "" : ": mangler"}</legend>
            ${cat.criteria.map((c, i) => html`<label for="c${i + 1}-${e.id}">${c}</label>
              <input id="c${i + 1}-${e.id}" name="c${i + 1}" type="number" min="1" max="10" inputmode="numeric" value="${s[`c${i + 1}`] ?? ""}">`)}
            <label for="r-${e.id}">Begrunnelse <span class="hint">(vises på kåringen)</span></label>
            <textarea id="r-${e.id}" name="reason" rows="2" maxlength="1000">${s.reason ?? ""}</textarea>
            <label class="choice"><input type="checkbox" name="inhabil" value="1"${s.inhabil ? html` checked` : ""}> Inhabil (kjenner deltakeren)</label>
            ${memberField(`m-${e.id}`)}
            <button type="submit">Lagre</button>
          </fieldset>
        </form>
      </li>`;
    })}</ul>
    <h2>Levering</h2>
    ${group.deliveredAt ? html`<p>Levert ${group.deliveredAt.slice(0, 10)} av ${group.deliveredBy}.</p>`
      : locked ? html`<p>Perioden har stengt.</p>`
      : html`<p>${missing ? `${missing} vurderinger mangler i alle kategorier til sammen. Bidrag merket inhabil teller som ferdige.` : "Alle bidrag er vurdert. Klar til levering."}
        Når vurderingen er levert, kan ingen endre poengene, heller ikke arrangøren.</p>
        <form method="post" action="/jury/lever?g=${group.id}" class="form">
          ${memberField("m-deliver")}
          <button type="submit"${missing ? html` disabled` : ""}>Lever endelig vurdering</button>
        </form>`}
    <form method="post" action="/logg-ut"><button type="submit" class="secondary">Logg ut</button></form>
  `;
}
