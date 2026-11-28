// Kontrollen og fjernkontrollen: kommandoer til VoteRoom, med status, tavle og stemmer for hånd. Samme skript for begge;
// fjernkontrollen har bare knappene for neste, angre og pause.
import { connect, command, keys, el, pts } from "./show-common.js";

const $ = (id) => document.getElementById(id);
const msg = (text) => {
  $("c-msg").textContent = text;
};
let view = null;
let manualKey = "";

const run = (action, args) => command(action, args).then(() => msg("")).catch((e) => msg(e.message));

const bind = (id, action, args) => $(id)?.addEventListener("click", () => run(action, args));
bind("c-next", "next");
bind("c-undo", "undo");
bind("c-pause", "pause");
bind("c-join", "join");
bind("c-prepare", "prepare");
bind("c-open", "open");
bind("c-newcode", "newcode");
for (const b of document.querySelectorAll("[data-countdown]")) b.addEventListener("click", () => run("countdown", { seconds: Number(b.dataset.countdown) }));

$("c-manual")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const counts = {};
  for (const input of e.target.querySelectorAll("input[data-id]")) {
    (counts[input.dataset.id] ??= {})[input.dataset.kind] = input.value === "" ? "" : Number(input.value);
  }
  run("manual", { counts });
});

const PHASE = { ready: "Ikke åpnet", open: "Stemmingen er åpen", jury: "Juryens poeng", web: "Internett", pub: "Salen", done: "Podiet" };

function render(v) {
  view = v;
  $("c-status").textContent = `${v.catName}: ${PHASE[v.phase]}${v.code ? ` · kode ${v.code}` : ""} · ${v.voters} mobiler tilkoblet · ${v.hallVotes} stemmer i salen${v.manual ? " · stemmer lagt inn for hånd" : ""}${v.pause ? " · PAUSE" : ""}`;
  $("c-next").textContent = v.label;
  $("c-next").disabled = v.label === "Ferdig" || v.label === "Ingen bidrag";
  if ($("c-cats")) {
    $("c-cats").replaceChildren(...v.categories.map((c) => {
      const a = el("a", { href: "#", text: `${c.name} (${c.count})` });
      if (c.id === v.cat) a.setAttribute("aria-current", "page");
      a.addEventListener("click", (e) => {
        e.preventDefault();
        run("category", { cat: c.id });
      });
      return el("li", {}, a);
    }));
    $("c-open").disabled = !v.prepared || !["ready", "open"].includes(v.phase);
    $("c-prepare").disabled = !["ready", "open"].includes(v.phase);
    $("c-join").textContent = v.showJoin ? "Skjul QR-koden" : "Vis QR-kode";
    const r = v.ready;
    $("c-ready").textContent = r ? `${r.done} av ${r.total} filer lastet ned på storskjermen${r.failed ? `, ${r.failed} feilet` : ""}.` : "Storskjermen har ikke meldt fra ennå.";
    $("c-board").querySelector("tbody").replaceChildren(...v.rows.map((row) => el("tr", {},
      el("td", { text: row.title }), el("td", { class: "n", text: pts(row.jury) }), el("td", { class: "n", text: pts(row.web) }),
      el("td", { class: "n", text: pts(row.hall) }), el("td", { class: "n", text: String(row.total) }))));
    const key = `${v.cat}|${v.rows.map((r) => r.id).join()}|${v.phase}`;
    if (key !== manualKey && !$("c-manual").contains(document.activeElement)) {
      manualKey = key;
      const locked = !["ready", "open"].includes(v.phase);
      $("c-manual-rows").replaceChildren(...v.rows.map((row) => el("fieldset", {},
        el("legend", { text: row.title }),
        el("label", { for: `h-${row.id}`, text: "Salen" }),
        el("input", { id: `h-${row.id}`, type: "number", min: "0", max: "9999", "data-id": row.id, "data-kind": "hall", required: "", ...(locked ? { disabled: "" } : {}) }),
        el("label", { for: `w-${row.id}`, text: "Internett (tom: bruk stemmene på nett)" }),
        el("input", { id: `w-${row.id}`, type: "number", min: "0", max: "99999", "data-id": row.id, "data-kind": "web", ...(locked ? { disabled: "" } : {}) }))));
    }
  }
}

connect(render, (ok) => {
  $("c-conn").textContent = ok ? "Tilkoblet." : "Mistet forbindelsen. Kobler til igjen …";
  $("c-conn").className = `notice ${ok ? "ok" : "error"}`;
});
keys(msg);
void view;
