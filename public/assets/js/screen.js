// Storskjermen: viser kåringen fra oppdateringene til VoteRoom. Laster ned alle filene i kategorien på forhånd til
// Cache Storage og spiller dem derfra, så visningen ikke er avhengig av nettet («Klar for visning»).
import { connect, keys, el, pts } from "./show-common.js";

const $ = (id) => document.getElementById(id);
const CACHE = "kaaring-filer";
let current = null;
let shownMedia = null;
const urls = new Map(); // id → blob:-adresse
let preloadKey = "";
let tick = null;

async function blobUrl(id) {
  if (urls.has(id)) return urls.get(id);
  const cache = await caches.open(CACHE);
  let res = await cache.match(`/skjerm/fil/${id}`);
  if (!res) {
    res = await fetch(`/skjerm/fil/${id}`, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`Fil ${id}: ${res.status}`);
    await cache.put(`/skjerm/fil/${id}`, res.clone());
  }
  const url = URL.createObjectURL(await res.blob());
  urls.set(id, url);
  return url;
}

async function preload(files) {
  const key = files.map((f) => f.id).join(",");
  if (key === preloadKey) return;
  preloadKey = key;
  let done = 0;
  let failed = 0;
  const report = () => fetch("/api/show/ready", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ done, total: files.length, failed }),
  }).catch(() => {});
  report();
  for (const f of files) {
    try {
      await blobUrl(f.id);
      done++;
    } catch {
      failed++;
    }
    report();
  }
}

function show(node, on) {
  node.hidden = !on;
}

async function renderMedia(entry) {
  const box = $("s-media");
  if (shownMedia === entry.id) return;
  shownMedia = entry.id;
  box.replaceChildren();
  try {
    const src = await blobUrl(entry.id);
    if (shownMedia !== entry.id) return;
    const node = entry.fileType.startsWith("image/")
      ? el("img", { src, alt: entry.title })
      : el("video", { src, controls: "", autoplay: "", playsinline: "" });
    box.replaceChildren(node);
  } catch {
    box.replaceChildren(el("p", { text: "Filen kunne ikke vises." }));
  }
}

function render(v) {
  current = v;
  const s = $("screen");
  s.dataset.state = v.phase;
  show($("s-pause"), v.pause);
  show($("s-join"), !v.pause && (v.showJoin || (v.phase === "open" && v.presentIndex < 0)));
  if (v.code) {
    $("s-qr").src = `/skjerm/qr.svg?k=${v.code}`;
    $("s-code").textContent = `${v.code.slice(0, 3)} ${v.code.slice(3)}`;
    $("s-url").textContent = (v.voteUrl || `${location.origin}/stem`).replace(/^https?:\/\//, "");
  }
  $("s-count").textContent = `${v.voters} tilkoblet · ${v.hallVotes} stemmer`;
  $("s-cat").textContent = v.catName;
  const sub = { ready: "", open: "Stemmingen er åpen", jury: v.group ? `Juryen: ${v.group}` : "Juryens poeng", web: "Publikum på internett", pub: "Salen", done: "Vinnerne" };
  $("s-sub").textContent = sub[v.phase] ?? "";

  // Presentasjonen av bidragene
  const present = v.present && ["ready", "open"].includes(v.phase);
  show($("s-present"), !!present);
  if (present) {
    $("s-title").textContent = v.present.title;
    $("s-by").textContent = v.present.by;
    renderMedia(v.present);
  } else shownMedia = null;

  // Begrunnelsen før poengene
  show($("s-reason"), !!v.reason);
  if (v.reason) {
    $("s-reason-title").textContent = `${v.reason.title} · ${v.reason.by}`;
    $("s-reason-texts").replaceChildren(...v.reason.texts.map((t) => el("blockquote", {}, el("p", { text: t.text || "(ingen begrunnelse)" }), el("footer", { text: t.group }))));
  }

  // Tavla
  const board = ["jury", "web", "pub", "done"].includes(v.phase) && !v.reason && v.podium.every((p) => !p.shown);
  show($("s-board"), board);
  if (board) {
    $("s-board").querySelector("tbody").replaceChildren(...v.rows.map((r, i) => el("tr", { class: v.last?.id === r.id ? "last" : "" },
      el("td", {}, el("span", { class: "rank", text: `${i + 1}.` }), ` ${r.title} `, el("small", { text: r.by })),
      el("td", { class: "n", text: pts(r.jury) }), el("td", { class: "n", text: pts(r.web) }),
      el("td", { class: "n", text: pts(r.hall) }), el("td", { class: "n total", text: String(r.total) }))));
  }

  // Podiet
  const pod = v.podium.some((p) => p.shown);
  show($("s-podium"), pod);
  if (pod) {
    $("s-podium").replaceChildren(...[2, 1, 3].map((place) => {
      const p = v.podium.find((x) => x.place === place);
      if (!p) return el("div", { class: "step empty" });
      return el("div", { class: `step place-${place}${p.shown ? " shown" : ""}` },
        el("p", { class: "place", text: `${place}.` }),
        p.shown ? el("p", { class: "title", text: p.title }) : null,
        p.shown ? el("p", { class: "by", text: p.by }) : null);
    }));
  }

  $("s-status").textContent = v.phase === "open" ? `${v.hallVotes} stemmer fra salen` : "";
  countdown();
  preload(v.files);
}

function countdown() {
  clearInterval(tick);
  const box = $("s-countdown");
  if (!current?.closeAt || current.phase !== "open") return show(box, false);
  const offset = Date.now() - current.now;
  const update = () => {
    const left = Math.max(0, Math.round((current.closeAt - (Date.now() - offset)) / 1000));
    box.textContent = left > 0 ? `Stemmingen stenger om ${left} s` : "Stemmingen er stengt";
    show(box, true);
    if (left <= 0) clearInterval(tick);
  };
  update();
  tick = setInterval(update, 250);
}

connect(render, (ok) => {
  document.body.classList.toggle("offline", !ok);
});
keys(() => {});
