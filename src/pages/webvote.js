// Stemming på internett: én stemme per kategori, som kan endres til stemmingen stenger. Ingen resultater vises.
import { html } from "./html.js";
import { CATEGORIES, formatDate, eventWhen } from "../settings.js";

const linkLabel = (url) => (/youtu/.test(url) ? "Se på YouTube" : /instagram/.test(url) ? "Se på Instagram" : "Se bildet");

// Visningen «Stem på nett» i prototypen. Uten innlogging vises status og innlogging (når stemmingen er åpen), med
// innlogging status, kategoriene og bidragene.
export function renderWebVote({ settings, user, category, entries, votes, phase, msg, google = false, microsoft = false }) {
  const status = phase === "before"
    ? `Internettstemmingen åpner ${formatDate(settings.webFrom)} og stenger ${formatDate(settings.webTo)}.`
    : phase === "after"
      ? `Internettstemmingen stengte ${formatDate(settings.webTo)}. Resultatet avsløres på kåringen ${eventWhen(settings)}.`
      : `Åpen til ${formatDate(settings.webTo)}. Én stemme per kategori, og du kan endre den til stemmingen stenger. Resultatet avsløres på kåringen ${eventWhen(settings)}.`;
  const open = phase === "open";
  return html`<div class="dkwrap" id="v-nett">
  <h1>Stem på nett</h1>
  <div class="status${open ? " open" : ""}" id="nStatus">${status}</div>
  ${!user && open ? html`<div id="nLogin" class="card nlogin">
   <p>Logg inn, så kan du stemme. Én stemme per kategori.</p>
   <div class="wfoot">${google ? html`<a class="btn main" href="/logg-inn/google?neste=%2Fstem-nett"><img class="idp" src="/assets/idp/google.svg" alt="" width="28" height="28">Fortsett med Google</a>` : ""}${microsoft ? html`<a class="btn${google ? "" : " main"}" href="/logg-inn/microsoft?neste=%2Fstem-nett"><img class="idp" src="/assets/idp/microsoft.svg" alt="" width="28" height="28">Fortsett med Microsoft</a>` : ""}<a class="btn${google || microsoft ? "" : " main"}" href="/delta?neste=%2Fstem-nett">Få en innloggingslenke på e-post</a></div>
  </div>` : ""}
  ${user && open ? html`<div id="nMain" class="jbody">
   <nav class="seg" id="nTabs" aria-label="Kategorier">${CATEGORIES.map(
     (c) => html`<a href="/stem-nett?k=${c.id}"${c.id === category ? html` aria-current="page"` : ""}>${c.name}${votes[c.id] ? " ✓" : ""}</a>`,
   )}</nav>
   ${msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
   <p class="hint" id="nInfo">Innlogget som ${user.email}. ${votes[category] ? "Du har stemt i denne kategorien, og kan endre stemmen." : "Du har ikke stemt i denne kategorien ennå."}${category !== "foto" ? ` Se ${category === "reels" ? "reelsene på Instagram" : "filmene på YouTube"} før du stemmer, så teller visningene for deltakerne.` : ""}</p>
   <div id="nList" class="vlist">${entries.length === 0 ? html`<section class="empty"><h2>Ingen bidrag i denne kategorien</h2></section>` : entries.map((e) => {
     const mine = e.user_id === user.id;
     const chosen = votes[category] === e.id;
     const thumb = html`<span class="th">${e.file_type.startsWith("image/") ? html`<img src="/stem-nett/bilde/${e.id}" alt="" loading="lazy">` : html`<span class="vid">${category === "reels" ? "Reel" : "Film"}</span>`}</span>`;
     const text = html`<span><b>${e.title}</b><br><span class="hint">${e.user_name}</span></span>`;
     return html`<div class="it vcw">${mine
       ? html`<div class="vc">${thumb}<span class="b">${text}<span class="mk">Ditt bidrag</span></span></div>`
       : html`<form method="post" action="/stem-nett"><input type="hidden" name="category" value="${category}"><input type="hidden" name="entry" value="${e.id}"><button type="submit" class="vc" aria-pressed="${chosen ? "true" : "false"}">${thumb}<span class="b">${text}<span class="mk">${chosen ? "✓ Din stemme" : "Stem"}</span></span></button></form>`}${e.url ? html`<a class="vlink" href="${e.url}" target="_blank" rel="noopener noreferrer">${linkLabel(e.url)} ↗</a>` : ""}</div>`;
   })}</div>
  </div>` : ""}
</div>`;
}
