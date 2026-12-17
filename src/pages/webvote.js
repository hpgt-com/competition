// Stemming på internett: én stemme per kategori, som kan endres til stemmingen stenger. Ingen resultater vises.
import { html } from "./html.js";
import { CATEGORIES, formatDate } from "../settings.js";

const linkLabel = (url) => (/youtu/.test(url) ? "Se på YouTube" : /instagram/.test(url) ? "Se på Instagram" : "Se bildet");

// Visningen «Stem på nett» i prototypen. Uten innlogging vises status og innlogging (når stemmingen er åpen), med
// innlogging status, kategoriene og bidragene.
export function renderWebVote({ settings, user, category, entries, votes, phase, msg, google = false, microsoft = false }) {
  const status = phase === "before"
    ? `Internettstemmingen åpner ${formatDate(settings.webFrom)} og stenger ${formatDate(settings.webTo)}.`
    : phase === "after"
      ? `Internettstemmingen stengte ${formatDate(settings.webTo)}. Resultatet avsløres på ${settings.eventName} ${formatDate(settings.eventDate)}.`
      : `Åpen til ${formatDate(settings.webTo)}. Én stemme per kategori, og du kan endre den til stemmingen stenger. Resultatet avsløres på ${settings.eventName} ${formatDate(settings.eventDate)}.`;
  const open = phase === "open";
  return html`<section class="view on" id="v-nett">
 <div class="vote">
  <div class="brand">Harstad Hang- og Paragliderklubb</div>
  <h1>Stem på nett</h1>
  <div class="status${open ? " open" : ""}" id="nStatus">${status}</div>
  ${!user && open ? html`<div id="nLogin" class="panel">
   <p class="stat">Logg inn, så kan du stemme. Én stemme per kategori.</p>
   <div class="acts">${google ? html`<a class="btn main" href="/logg-inn/google?neste=%2Fstem-nett">Fortsett med Google</a>` : ""}${microsoft ? html`<a class="btn${google ? "" : " main"}" href="/logg-inn/microsoft?neste=%2Fstem-nett">Fortsett med Microsoft</a>` : ""}<a class="btn${google || microsoft ? "" : " main"}" href="/delta?neste=%2Fstem-nett">Få en innloggingslenke på e-post</a></div>
  </div>` : ""}
  ${user && open ? html`<div id="nMain">
   <nav class="seg" id="nTabs" aria-label="Kategorier">${CATEGORIES.map(
     (c) => html`<a class="btn sm${c.id === category ? " main" : ""}" href="/stem-nett?k=${c.id}"${c.id === category ? html` aria-current="page"` : ""}>${c.name}${votes[c.id] ? " ✓" : ""}</a>`,
   )}</nav>
   ${msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
   <p class="stat" id="nInfo">Innlogget som ${user.email}. ${votes[category] ? "Du har stemt i denne kategorien, og kan endre stemmen." : "Du har ikke stemt i denne kategorien ennå."}${category !== "foto" ? ` Se ${category === "reels" ? "reelsene på Instagram" : "filmene på YouTube"} før du stemmer, så teller visningene for deltakerne.` : ""}</p>
   <div id="nList">${entries.length === 0 ? html`<p class="n">Ingen bidrag i denne kategorien.</p>` : entries.map((e) => {
     const mine = e.user_id === user.id;
     const chosen = votes[category] === e.id;
     return html`<div class="it"><span>${e.file_type.startsWith("image/") ? html`<img src="/stem-nett/bilde/${e.id}" alt="" loading="lazy">` : ""}</span><div><h3 aria-level="2">${e.title}</h3><p>${e.user_name}${e.url ? html` · <a href="${e.url}" target="_blank" rel="noopener noreferrer">${linkLabel(e.url)} ↗</a>` : ""}</p></div><div class="acts">${mine
       ? html`<span class="stat">Ditt bidrag</span>`
       : html`<form method="post" action="/stem-nett"><input type="hidden" name="category" value="${category}"><input type="hidden" name="entry" value="${e.id}"><button type="submit" class="btn sm${chosen ? " main" : ""}" aria-pressed="${chosen ? "true" : "false"}">${chosen ? "Din stemme" : "Stem"}</button></form>`}</div></div>`;
   })}</div>
   <form method="post" action="/logg-ut" class="acts"><button type="submit" class="btn sm">Logg ut</button></form>
  </div>` : ""}
 </div>
</section>`;
}
