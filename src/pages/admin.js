// Styrets sider bak Access. Godkjenning og avvisning med begrunnelse. Virker uten JavaScript.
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
