// Stemming på internett: én stemme per kategori, som kan endres til stemmingen stenger. Ingen resultater vises.
import { html } from "./html.js";
import { CATEGORIES, formatDate } from "../settings.js";

const linkLabel = (url) => (/youtu/.test(url) ? "Se på YouTube" : /instagram/.test(url) ? "Se på Instagram" : "Åpne lenken");

export function renderWebVote({ settings, user, category, entries, votes, phase, msg }) {
  const cat = CATEGORIES.find((c) => c.id === category);
  const status = phase === "before"
    ? `Internettstemmingen åpner ${formatDate(settings.webFrom)} og stenger ${formatDate(settings.webTo)}.`
    : phase === "after"
      ? `Internettstemmingen stengte ${formatDate(settings.webTo)}. Resultatet avsløres på ${settings.eventName} ${formatDate(settings.eventDate)}.`
      : `Åpen til ${formatDate(settings.webTo)}. Én stemme per kategori, og du kan endre den til stemmingen stenger. Resultatet avsløres på ${settings.eventName} ${formatDate(settings.eventDate)}.`;
  return html`
    <h1>Stem på internett</h1>
    ${msg ? html`<p class="notice ${msg.kind}" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
    <p class="notice ${phase === "open" ? "ok" : ""}">${status}</p>
    <p>Innlogget som ${user.email}. ${votes[category] ? "Du har stemt i denne kategorien, og kan endre stemmen." : "Du har ikke stemt i denne kategorien ennå."}
      ${category !== "foto" ? `Se ${category === "reels" ? "reelsene på Instagram" : "filmene på YouTube"} før du stemmer, så teller visningene for deltakerne.` : ""}</p>
    <nav aria-label="Kategorier"><ul class="tabs">${CATEGORIES.map(
      (c) => html`<li><a href="/stem-nett?k=${c.id}"${c.id === category ? html` aria-current="page"` : ""}>${c.name}${votes[c.id] ? " ✓" : ""}</a></li>`,
    )}</ul></nav>
    <h2>${cat.name}</h2>
    ${phase === "before" ? html`<p>Bidragene vises når stemmingen åpner.</p>` : entries.length === 0 ? html`<p>Ingen bidrag i denne kategorien.</p>` : html`
    <ul class="entries">${entries.map((e) => {
      const mine = e.user_id === user.id;
      const chosen = votes[category] === e.id;
      return html`<li>
        <h3>${e.title}</h3>
        <p>${e.user_name}${e.url ? html` · <a href="${e.url}" rel="noopener noreferrer">${linkLabel(e.url)}</a>` : ""}</p>
        ${e.file_type.startsWith("image/") ? html`<p><img class="entry-image" src="/stem-nett/bilde/${e.id}" alt="${e.title}" loading="lazy"></p>` : ""}
        ${mine ? html`<p><strong>Ditt bidrag</strong></p>`
          : phase === "open" ? html`<form method="post" action="/stem-nett"><input type="hidden" name="category" value="${category}">
              <input type="hidden" name="entry" value="${e.id}">
              <button type="submit"${chosen ? html` class="chosen" aria-pressed="true"` : html` aria-pressed="false"`}>${chosen ? "Din stemme" : "Stem"}</button></form>`
          : chosen ? html`<p><strong>Din stemme</strong></p>` : ""}
      </li>`;
    })}</ul>`}
    <form method="post" action="/logg-ut"><button type="submit" class="secondary">Logg ut</button></form>
  `;
}
