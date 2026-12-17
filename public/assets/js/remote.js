// Fjernkontrollen (visningen «Fjernkontroll» i prototypen, renderRemote): neste, angre, stor QR-kode, pause, alle
// vinnere og stemmingen i salen, med status fra VoteRoom over WebSocket. Ingen HTML fra strenger (Trusted Types).
import { connect, command, keys, el } from "./show-common.js";

const $ = (id) => document.getElementById(id);
const msg = (text) => {
  $("rMsg").textContent = text;
};
const run = (action, args) => command(action, args).then(() => msg("")).catch((e) => msg(e.message));
const fmtHall = (h) => (h ? `${h.slice(0, 3)} ${h.slice(3)}` : "");

$("rNext").addEventListener("click", () => run("next"));
$("rPrev").addEventListener("click", () => run("undo"));
$("rQr").addEventListener("click", () => run("join"));
$("rPause").addEventListener("click", () => run("pause"));
$("rAll").addEventListener("click", () => run("all"));
$("rOpen").addEventListener("click", () => run("open"));
$("rCount").addEventListener("click", () => run("countdown", { seconds: 60 }));
for (const b of $("rTabs").querySelectorAll("button")) b.addEventListener("click", () => run("category", { cat: b.dataset.cat }));

function render(v) {
  for (const b of $("rTabs").querySelectorAll("button")) b.className = b.dataset.cat === v.cat ? "on" : "";
  $("rNow").textContent = v.nowText;
  $("rNextTxt").textContent = v.pause ? "Fjern pauseskjermen" : v.showJoin ? "Skjul QR-koden" : v.showAll ? "Skjul alle vinnere" : v.showThanks && v.label !== "Kåringen er ferdig" ? "Skjul takkeskjermen" : v.label;
  $("rNext").textContent = "Neste";
  const special = v.pause || v.showJoin || v.showAll;
  $("rNext").disabled = (v.count === 0 || v.label === "Kåringen er ferdig") && !special;
  $("rPrev").disabled = !v.canUndo && !special && !v.showThanks;
  $("rQr").classList.toggle("on", !!v.showJoin);
  $("rPause").classList.toggle("on", !!v.pause);
  $("rAll").classList.toggle("on", !!v.showAll);
  $("rOpen").hidden = v.phase !== "ready";
  $("rCount").hidden = !(v.phase === "open" && !v.closeAt);
  $("rStat").replaceChildren("Kode for salen: ", el("b", { text: fmtHall(v.hallCode) }), " · Tilkoblet: ", el("b", { text: String(v.voters) }),
    ` · Stemmer i ${v.catName.toLowerCase()}: `, el("b", { text: String(v.hallVotes) }));
}

connect(render, (ok) => msg(ok ? "" : "Mistet forbindelsen. Kobler til igjen …"));
keys(msg);
