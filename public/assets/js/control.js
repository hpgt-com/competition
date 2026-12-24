// Kåring (visningen «Kåring» i prototypen, renderCtl): kommandoer til VoteRoom, status, formel og vekter, klar for
// visning, stemmer for hånd, premier og fasit. Ingen HTML fra strenger (Trusted Types): alt bygges med el().
import { connect, command, keys, el } from "./show-common.js";

const $ = (id) => document.getElementById(id);
const say = (id, text) => {
  $(id).textContent = text;
};
const run = (action, args, out = "cMsg") => command(action, args).then(() => say(out, "")).catch((e) => {
  say(out, e.message);
  delete $(out).dataset.auto;
});
const fmtHall = (h) => (h ? `${h.slice(0, 3)} ${h.slice(3)}` : "");
const fmt1 = (t) => (Math.round(t * 10) / 10).toLocaleString("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ptxt = (v) => (v == null ? "" : Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : fmt1(v));
const PHASE = { ready: "Stemmingen i salen er ikke åpnet", open: "Stemmingen i salen er åpen", jury: "Juryens poeng", web: "Poeng fra internett", pub: "Poeng fra salen", done: "Endelig resultat" };
let view = null;
let manualKey = "";
let prizeKey = "";

async function settings(values) {
  const res = await fetch("/api/show/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
  const body = await res.json().catch(() => ({}));
  say("cMsg", res.ok ? "" : body.error || `Feil ${res.status}`);
}

// Menyen ved «Neste» (delt knapp, som i prototypen): plasseres under pilen, lukkes etter et valg og styres med piltastene.
// Plasseringen settes med CSSOM, som CSP-en tillater (ikke style-attributter i HTML).
{
  const menu = $("cMore");
  const arrow = $("cMoreBtn");
  menu.addEventListener("toggle", (e) => {
    const open = e.newState === "open";
    arrow.setAttribute("aria-expanded", String(open));
    if (!open) return;
    const r = arrow.getBoundingClientRect();
    const w = menu.offsetWidth;
    const h = menu.offsetHeight;
    menu.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, r.right - w))}px`;
    let top = r.bottom + 6;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
    menu.style.top = `${top}px`;
    [...menu.querySelectorAll("button")].find((b) => !b.disabled)?.focus();
  });
  menu.addEventListener("click", (e) => {
    if (e.target.closest("button")) setTimeout(() => menu.hidePopover(), 0);
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...menu.querySelectorAll("button")].filter((b) => !b.disabled);
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  });
}

// Knappene
const bind = (id, action, args) => $(id).addEventListener("click", () => run(action, args));
bind("cOpen", "open");
bind("cCountX", "uncount");
bind("cJoin", "join");
bind("cThanks", "thanks");
bind("cNext", "next");
bind("cAllJ", "alljury");
bind("cUndo", "undo");
bind("cPrev", "prev");
bind("cRepeat", "repeat");
bind("cSkip", "skip");
$("cCount").addEventListener("click", () => run("countdown", { seconds: Number($("cCountS").value) || 60 }));
$("cPrep").addEventListener("click", () => run("prepare", {}, "cPrepMsg"));
// Kategoriene som er med i kåringen. Minst én må være med (Workeren avviser ellers, og avkryssingen settes tilbake).
for (const b of $("cInclude").querySelectorAll("input")) {
  b.addEventListener("change", () => run("include", { cats: [...$("cInclude").querySelectorAll("input:checked")].map((x) => x.dataset.cat) }, "cPrepMsg"));
}
for (const b of $("cTabs").querySelectorAll("button")) b.addEventListener("click", () => run("category", { cat: b.dataset.cat }));
for (const b of $("cMode").querySelectorAll("button")) b.addEventListener("click", () => settings({ mode: b.dataset.mode }));
$("cW").addEventListener("change", (e) => settings({ wJ: Number(e.target.value) }));
$("cN").addEventListener("change", (e) => settings({ wN: Number(e.target.value) }));
$("cWhy").addEventListener("change", (e) => settings({ whyFirst: e.target.checked }));
$("cWebAll").addEventListener("change", (e) => settings({ webAll: e.target.checked }));
$("cTop").addEventListener("change", (e) => {
  const v = parseInt(e.target.value, 10);
  settings({ topN: Number.isFinite(v) ? Math.max(0, Math.min(20, v)) : 5 });
});

// To trykk for det som ikke kan angres, som twoStep i prototypen
function twoStep(button, text, action) {
  if (button.dataset.armed) {
    delete button.dataset.armed;
    button.textContent = button.dataset.label;
    action();
    return;
  }
  button.dataset.label = button.textContent;
  button.dataset.armed = "1";
  button.textContent = text;
  setTimeout(() => {
    if (!button.dataset.armed) return;
    delete button.dataset.armed;
    button.textContent = button.dataset.label;
  }, 4000);
}
$("cHallNew").addEventListener("click", (e) => twoStep(e.currentTarget, "Trykk igjen for ny kode", () => run("newcode")));
$("cClearV").addEventListener("click", (e) => twoStep(e.currentTarget, "Trykk igjen for å slette stemmene", () => run("clearvotes")));
// Bare i testmiljøet: starter kåringen på nytt
$("cResetTest")?.addEventListener("click", (e) => twoStep(e.currentTarget, "Trykk igjen for å nullstille kåringen", async () => {
  const res = await fetch("/api/show/reset", { method: "POST" });
  const body = await res.json().catch(() => ({}));
  say("cResetMsg", res.ok ? "Kåringen er nullstilt. Klargjør kategoriene for visning på nytt." : body.error || `Feil ${res.status}`);
}));
$("cManualP").addEventListener("submit", (e) => {
  e.preventDefault();
  twoStep($("cManualGo"), "Trykk igjen for å erstatte stemmene", () => {
    const counts = {};
    for (const input of $("cManual").querySelectorAll("input[data-id]")) {
      // Tomt felt for internett: tallet er skjult, og stemmene på nett brukes som de er
      if (input.dataset.kind === "web" && input.value === "") continue;
      (counts[input.dataset.id] ??= {})[input.dataset.kind] = Number(input.value) || 0;
    }
    run("manual", { counts }, "cManualMsg");
  });
});

// Lyd: fanfare når vinneren står på pallen, på maskinen der det klikkes (fanfare() i prototypen)
const SOUND = "hpgt-lyd";
try {
  $("cSound").checked = localStorage.getItem(SOUND) === "1";
} catch {
  // uten lagring er lyden av
}
$("cSound").addEventListener("change", (e) => {
  try {
    localStorage.setItem(SOUND, e.target.checked ? "1" : "0");
  } catch {
    // ignoreres
  }
});
let ac = null;
function fanfare() {
  try {
    ac ??= new AudioContext();
    const t0 = ac.currentTime + 0.03;
    for (const [f, dt, len] of [[523.25, 0, 0.3], [659.25, 0.15, 0.3], [783.99, 0.3, 0.3], [1046.5, 0.48, 1.6], [783.99, 0.48, 1.6], [659.25, 0.48, 1.6]]) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + dt);
      g.gain.linearRampToValueAtTime(0.18, t0 + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dt + len);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t0 + dt);
      o.stop(t0 + dt + len + 0.1);
    }
  } catch {
    // uten lyd
  }
}

function formula(v) {
  const s = v.settings;
  const rest = Math.max(0, 100 - s.wJ - s.wN);
  const xj = s.wJ / 10;
  const xp = rest / 10;
  const xn = s.wN / 10;
  const tie = "Likt antall stemmer deler plasspoengene: to bidrag på delt førsteplass får (12 + 10) ÷ 2 = 11 hver. Ingen stemmer gir 0.";
  const sum = `Poengene ganges med vekten: jury ×${xj}, salen ×${xp}, internett ×${xn}. Sum = jurypoeng + salpoeng + nettpoeng, maks ${12 * xj} + ${12 * xp} + ${12 * xn} = 120. Alle poeng rundes av til hele tall, og tallene på tavla legges rett sammen. Ved likt resultat vinner høyest jurysum.`;
  const items = s.mode === "rank"
    ? [["Alle tre grupper gir plasspoeng: plass 1 til 10 gir 12, 10, 8, 7, 6, 5, 4, 3, 2 og 1. Juryen rangerer etter sum av fire kriterier (maks 40), salen og internett etter antall stemmer."], [tie], [sum], ["Enkelt og forutsigbart, men 37 mot 36 fra juryen gir like stor forskjell som 37 mot 25.", "n"]]
    : s.mode === "hybrid"
      ? [[`Juryen: ${12 * xj} × (bidragets jurysum − laveste jurysum) ÷ (høyeste − laveste), rundet av til hele poeng. Beste bidrag får ${12 * xj}, svakeste 0, og resten fordeles etter hvor nær de ligger. 37 mot 36 blir nesten likt, mens juryen beholder hele sin vekt.`], ["Salen og internett gir plasspoeng: 12, 10, 8, 7, 6, 5, 4, 3, 2 og 1 etter antall stemmer."], [tie], [sum], ["Publikum har et fast tak, slik at en stor vennegjeng aldri gir mer enn 12 plasspoeng.", "n"]]
      : [["Alle tre grupper: 12 × bidragets resultat ÷ beste resultat i gruppen (jurysum eller antall stemmer)."], [sum], ["Avstandene beholdes overalt, også en klar publikumsfavoritt får mer igjen.", "n"]];
  const gl = v.groups.filter((g) => g.share > 0);
  const tt = gl.reduce((a, g) => a + g.share, 0);
  if (gl.length > 1) items.push([`I ${v.catName.toLowerCase()} deles juryens poeng mellom ${gl.map((g) => `${g.name} (${Math.round((100 * g.share) / tt)} %)`).join(" og ")}. Hver gruppes poeng regnes om for seg, så en streng og en raus jury teller like mye. Mangler en gruppe for et bidrag, fordi den er inhabil eller ikke har levert, teller de andre gruppene for det bidraget.`]);
  $("cFormula").replaceChildren(...items.map(([t, c]) => el("li", c ? { class: c, text: t } : { text: t })));
  $("cWl").replaceChildren("Jury ", el("b", { text: `${s.wJ} % (×${xj})` }), " · Salen ", el("b", { text: `${rest} % (×${xp})` }), " · Internett ", el("b", { text: `${s.wN} % (×${xn})` }));
}

let podShown = 0;
function render(v) {
  view = v;
  const n = v.count;
  const locked = v.locked;
  for (const b of $("cTabs").querySelectorAll("button")) b.className = b.dataset.cat === v.cat ? "on" : "";
  const jd = v.phase === "jury" ? (v.group ? `${v.group} ${v.shown.jury}` : v.shown.jury) : v.shown.jury;
  const wd = v.phase === "web" ? (v.settings.webAll ? (v.shown.web ? "vist" : "ikke vist") : `vist ${v.shown.web}/${n}`) : ["pub", "done"].includes(v.phase) ? "vist" : "ikke vist";
  $("cStat").replaceChildren(
    "Status: ", el("b", { text: PHASE[v.phase] }), ` · Jury vist ${jd}/${n} · Internett ${wd} · Salen vist ${v.shown.hall}/${n}`, el("br"),
    el("b", { text: String(v.webVotes) }), ` nettstemmer (nett ${v.phase === "ready" ? "åpent" : "stengt"}) · `, el("b", { text: String(v.hallVotes) }), " stemmer i salen", el("br"),
    "Tilkoblet i salen nå: ", el("b", { text: String(v.voters) }), v.phase === "open" && v.voters ? ` · ${Math.round(100 * Math.min(1, v.hallVotes / v.voters))} % har stemt` : "", el("br"),
    "Kode for salen: ", el("b", { text: v.hallCode ? fmtHall(v.hallCode) : "lages når stemmingen åpner" }),
  );
  if (!$("cMsg").textContent || $("cMsg").dataset.auto) {
    const waiting = v.groups.filter((g) => !g.delivered).map((g) => g.name);
    const text = locked ? "" : [v.missing ? `${v.missing} juryvurderinger mangler i denne kategorien.` : "", waiting.length ? `Venter på levering fra: ${waiting.join(", ")}.` : "", !v.hallVotes ? "Ingen stemmer fra salen ennå." : "", v.settings.wN > 0 && !v.webVotes ? "Ingen stemmer fra internett ennå." : ""].filter(Boolean).join(" ");
    $("cMsg").textContent = text;
    $("cMsg").dataset.auto = "1";
  }
  const closed = v.phase === "open" && v.closeAt && Date.now() >= v.closeAt;
  $("cOpen").hidden = v.phase !== "ready";
  $("cCountWrap").hidden = !(v.phase === "open" && !v.closeAt);
  $("cCountX").hidden = !(v.phase === "open" && v.closeAt && !closed);
  $("cJoin").textContent = v.showJoin ? "Skjul QR-koden på skjermen" : "Vis QR-kode på skjermen";
  $("cHallNew").hidden = !v.hallCode;
  $("cThanks").hidden = !(v.sponsors?.length || v.thanksJury?.length);
  $("cThanks").textContent = v.showThanks ? "Skjul takkeskjermen" : "Vis takk til juryen og sponsorene";
  $("cNext").textContent = v.label;
  $("cPh").textContent = PHASE[v.phase];
  $("cNext").disabled = !n || v.label === "Kåringen er ferdig";
  $("cAllJ").disabled = !(v.phase === "jury" && v.label !== "Gå videre til internett" && v.label !== "Gå videre til salen");
  $("cPrev").disabled = !(!locked && (v.presentIndex >= 0 || v.presented));
  $("cRepeat").disabled = locked || !n;
  $("cSkip").disabled = locked || v.presented;
  // Pilen ved «Neste» er av når ingen av valgene i menyen passer akkurat nå
  $("cMoreBtn").disabled = ["cPrev", "cRepeat", "cSkip", "cAllJ"].every((id) => $(id).disabled);
  $("cWhy").checked = !!v.settings.whyFirst;
  $("cWebAll").checked = !!v.settings.webAll;
  if (document.activeElement !== $("cTop")) $("cTop").value = v.settings.topN ?? 5;
  $("cWebAll").disabled = v.phase === "web";
  $("cClearV").disabled = locked || !v.hallVotes;
  for (const b of $("cMode").querySelectorAll("button")) b.className = b.dataset.mode === v.settings.mode ? "on" : "";
  $("cW").value = v.settings.wJ;
  $("cN").value = v.settings.wN;
  formula(v);

  // Klar for visning: kategoriene som er klargjort, og fremdriften storskjermen melder for filene i alle sammen
  const r = v.ready;
  const loaded = !!r && r.done === r.total && !r.failed;
  const status = !r ? "Storskjermen er ikke koblet til." : loaded ? "Lastet ned på storskjermen." : `Storskjermen laster ned filene: ${r.done} av ${r.total}${r.failed ? `, ${r.failed} feilet` : ""}.`;
  for (const b of $("cInclude").querySelectorAll("input")) b.checked = !!v.categories.find((k) => k.id === b.dataset.cat)?.included;
  $("cReady").replaceChildren(...v.categories.filter((k) => k.included).map((k) => {
    const ok = k.prepared && loaded;
    const text = !k.prepared ? "Ikke klargjort ennå." : !k.count ? "Ingen godkjente bidrag. Hoppes over." : `${k.count} bidrag. ${status}`;
    return el("li", {}, el("span", { class: ok || (k.prepared && !k.count) ? "ok" : "no", text: ok || (k.prepared && !k.count) ? "✓" : "!" }), el("span", {}, el("b", { text: `${k.name}:` }), ` ${text}`));
  }));

  // Stemmer for hånd
  const key = `${v.cat}|${v.manualRows.map((m) => `${m.id}:${m.hall}:${m.web}`).join()}|${locked}`;
  if (key !== manualKey && !$("cManualP").contains(document.activeElement)) {
    manualKey = key;
    const input = (row, kind, value, max) => el("input", { type: "number", min: "0", max, "data-id": row.id, "data-kind": kind, value: value == null ? "" : String(value), ...(value == null ? { placeholder: "Skjult" } : {}), "aria-label": `${kind === "hall" ? "Salen" : "Internett"}: ${row.title}`, ...(locked ? { disabled: "" } : {}) });
    $("cManual").replaceChildren(...v.manualRows.map((row) => el("tr", {}, el("td", { text: row.title }), el("td", { class: "n" }, input(row, "hall", row.hall, "9999")), el("td", { class: "n" }, input(row, "web", row.web, "99999")))));
  }
  $("cManualGo").disabled = locked || !v.manualRows.length;

  // Premier
  const pk = `${v.cat}|${v.settings.prizes.join("|")}`;
  if (pk !== prizeKey && !$("cPrizes").contains(document.activeElement)) {
    prizeKey = pk;
    $("cPrizes").replaceChildren(...[0, 1, 2].map((i) => {
      const input = el("input", { type: "text", maxlength: "200", "data-i": String(i), value: v.settings.prizes[i] ?? "", placeholder: "F.eks. gavekort 1 000 kr (sponsor)" });
      input.addEventListener("change", () => settings({ prizes: { cat: v.cat, list: [...$("cPrizes").querySelectorAll("input")].map((x) => x.value) } }));
      return el("label", { class: "f" }, `${i + 1}. plass`, input);
    }));
  }

  // Fasit, når juryen og internettstemmingen er stengt (secretsOpen i src/worker/room.js)
  $("cFasitWait").hidden = v.fasitOpen;
  $("cFasitN").hidden = !v.fasitOpen;
  $("cTable").replaceChildren(...v.fasit.map((f, i) => el("tr", { class: i === 0 ? "lead" : "" },
    el("td", { text: `${i + 1}. ${f.title}` }), el("td", { class: "n", text: ptxt(f.jurySum) }), el("td", { class: "n", text: ptxt(f.jury) }),
    el("td", { class: "n", text: String(f.votesWeb) }), el("td", { class: "n", text: ptxt(f.web) }), el("td", { class: "n", text: String(f.votesHall) }),
    el("td", { class: "n", text: ptxt(f.hall) }), el("td", { class: "n", text: ptxt(f.total) }))));

  // Fanfare når vinneren kommer på pallen
  const pod = v.podium.filter((p) => p.shown).length;
  if ($("cSound").checked && v.phase === "done" && pod > podShown && pod === v.podium.length) fanfare();
  podShown = pod;
}

connect(render, (ok) => {
  if (!ok) {
    $("cMsg").textContent = "Mistet forbindelsen. Kobler til igjen …";
    delete $("cMsg").dataset.auto;
  } else if (view) render(view);
}, "kontroll");
keys((text) => say("cMsg", text));
