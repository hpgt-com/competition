// Storskjermen (visningen «Storskjerm» i prototypen, renderScreen): tavla, presentasjonen, begrunnelsene, pallen, alle
// vinnere, pauseskjerm og stor QR-kode, fra oppdateringene til VoteRoom over WebSocket. Laster ned alle filene i
// kategorien på forhånd til Cache Storage og viser dem derfra, så visningen tåler at nettet faller ut («Klar for
// visning»). Ingen HTML fra strenger (Trusted Types): alt bygges med el().
import { connect, command, keys, el } from "./show-common.js";

const $ = (id) => document.getElementById(id);
const CACHE = "kaaring-filer";
const urls = new Map(); // id → blob:-adresse
let preloadKey = "";
let view = null;
let online = true;
let tick = null;

const fmt1 = (t) => (Math.round(t * 10) / 10).toLocaleString("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ptxt = (v) => (v == null ? "" : Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : fmt1(v));
const fmtHall = (h) => (h ? `${h.slice(0, 3)} ${h.slice(3)}` : "");
const mmss = (ms) => {
  const t = Math.ceil(ms / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
const voteHost = () => (view?.voteUrl || `${location.origin}/stem`).replace(/^https?:\/\//, "");

// ---- Filene ----

// Adressen til filen, med versjonen fra VoteRoom (filstørrelse og når bidraget ble endret). Byttes filen, får den ny
// adresse, så verken Cache Storage eller nettleserens cache gir den gamle.
const versions = new Map(); // id → versjon
const fileUrl = (id) => `/skjerm/fil/${id}?v=${encodeURIComponent(versions.get(id) ?? "")}`;

async function blobUrl(id) {
  const src = fileUrl(id);
  if (urls.has(src)) return urls.get(src);
  const cache = await caches.open(CACHE);
  let res = await cache.match(src);
  if (!res) {
    res = await fetch(src, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`Fil ${id}: ${res.status}`);
    await cache.put(src, res.clone());
  }
  const url = URL.createObjectURL(await res.blob());
  urls.set(src, url);
  return url;
}

async function preload(files) {
  for (const f of files) versions.set(f.id, f.v ?? "");
  const key = files.map((f) => `${f.id}:${f.v ?? ""}`).join(",");
  if (key === preloadKey) return;
  preloadKey = key;
  let done = 0;
  let failed = 0;
  const report = () => fetch("/api/show/ready", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done, total: files.length, failed }) }).catch(() => {});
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
  // Gamle versjoner og filer som ikke er med lenger, tas ut av cachen
  try {
    const wanted = new Set(files.map((f) => fileUrl(f.id)));
    const cache = await caches.open(CACHE);
    for (const req of await cache.keys()) {
      const u = new URL(req.url);
      if (!wanted.has(u.pathname + u.search)) await cache.delete(req);
    }
  } catch {
    // Cache Storage er ikke tilgjengelig: filene hentes fra nettet
  }
}

// Miniatyr: bildet fra cachen, eller filen direkte til den er lastet ned. Video får ingen miniatyr.
function thumb(e) {
  if (!e || !String(e.fileType).startsWith("image/")) return el("span");
  const img = el("img", { alt: "", src: urls.get(fileUrl(e.id)) ?? fileUrl(e.id) });
  return img;
}

// ---- Effekter: konfetti og fyrverkeri på pallen, som i prototypen ----
// Som i prototypen vises effektene også når maskinen har «Reduser bevegelse» eller animasjonseffektene av (vanlig på
// Windows-PC-er og skjermer som lånes): storskjermen er en forestilling for salen, ikke for den som har maskinen.
// Animasjonene i CSS følger fortsatt innstillingen, også det som i prototypen.

const FX = { P: [], amb: false, fw: false, run: false, cv: null, g: null, W: 0, H: 0 };
const FXC = ["#ffd678", "#f1f3f7", "#e0a675", "#3fe0c5", "#ff8a6e", "#c9b6ff"];
function fxInit() {
  let cv = $("confetti");
  if (!cv) {
    cv = el("canvas", { id: "confetti", "aria-hidden": "true" });
    $("screen").append(cv);
  }
  FX.cv = cv;
  FX.W = cv.width = innerWidth;
  FX.H = cv.height = innerHeight;
  FX.g = cv.getContext("2d");
}
function fxLoop() {
  if (FX.run || !FX.g) return;
  FX.run = true;
  let t = 0;
  const step = () => {
    const { g, W, H } = FX;
    t++;
    g.clearRect(0, 0, W, H);
    if (FX.fw && t % 95 === 0) rocket(Math.random() < 0.5 ? W * (0.04 + Math.random() * 0.14) : W * (0.82 + Math.random() * 0.14), H * (0.16 + Math.random() * 0.22), FXC[Math.floor(Math.random() * FXC.length)]);
    if (FX.amb && FX.P.length < 110 && t % 3 === 0) FX.P.push({ x: Math.random() * W, y: -12, vx: 0, vy: 1 + Math.random() * 1.6, r: 3 + Math.random() * 4, a: Math.random() * 6.3, va: (Math.random() - 0.5) * 0.12, c: FXC[Math.floor(Math.random() * FXC.length)], s: Math.random() < 0.6, amb: true, ph: Math.random() * 6.3 });
    const born = [];
    FX.P = FX.P.filter((p) => {
      if (p.rk) {
        if (p.vy >= -1 || p.y <= p.ty) {
          for (let i = 0; i < 110; i++) {
            const a = (Math.PI * 2 * i) / 110;
            const sp = 2.5 + Math.random() * 5.5;
            born.push({ sk: true, x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, dec: 0.009 + Math.random() * 0.008, c: Math.random() < 0.25 ? "#fff" : p.c });
          }
          return false;
        }
        return true;
      }
      if (p.sk) return p.life > 0;
      return p.y < H + 30 && p.x > -60 && p.x < W + 60;
    });
    FX.P.push(...born);
    g.globalCompositeOperation = "lighter";
    for (const p of FX.P) {
      if (p.rk) {
        p.vy += 0.2;
        p.x += p.vx;
        p.y += p.vy;
        g.fillStyle = p.c;
        for (let k = 0; k < 6; k++) {
          g.globalAlpha = 1 - k / 6;
          g.beginPath();
          g.arc(p.x - p.vx * k * 1.5, p.y - p.vy * k * 1.5, 3.2 - k * 0.4, 0, 6.3);
          g.fill();
        }
      } else if (p.sk) {
        p.vy += 0.05;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.dec;
        g.fillStyle = p.c;
        g.globalAlpha = Math.max(0, p.life);
        g.beginPath();
        g.arc(p.x, p.y, 2.8, 0, 6.3);
        g.fill();
      }
    }
    g.globalCompositeOperation = "source-over";
    for (const p of FX.P) {
      if (p.rk || p.sk) continue;
      if (p.amb) {
        p.ph += 0.03;
        p.x += Math.sin(p.ph) * 0.8;
      } else {
        p.vy += 0.28;
        p.vx *= 0.992;
        p.x += p.vx;
      }
      p.y += p.vy;
      p.a += p.va;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.a);
      g.globalAlpha = p.amb ? 0.75 : 1;
      g.fillStyle = p.c;
      if (p.s) g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      else {
        g.beginPath();
        g.arc(0, 0, p.r / 1.4, 0, 6.3);
        g.fill();
      }
      g.restore();
    }
    if (FX.P.length || FX.amb || FX.fw) requestAnimationFrame(step);
    else {
      FX.run = false;
      g.clearRect(0, 0, W, H);
    }
  };
  requestAnimationFrame(step);
}
function burst(n = 170) {
  fxInit();
  for (let i = 0; i < n; i++) {
    const left = i % 2 === 0;
    FX.P.push({ x: left ? FX.W * 0.06 : FX.W * 0.94, y: FX.H * 0.88, vx: (left ? 1 : -1) * (3 + Math.random() * 8), vy: -(10 + Math.random() * 10), r: 4 + Math.random() * 5, a: Math.random() * 6.3, va: (Math.random() - 0.5) * 0.3, c: FXC[i % FXC.length], s: Math.random() < 0.5 });
  }
  fxLoop();
}
function rocket(x, ty, c) {
  fxInit();
  FX.P.push({ rk: true, x, y: FX.H + 5, vx: (Math.random() - 0.5) * 1.2, vy: -Math.sqrt(2 * 0.2 * (FX.H - ty)) * 1.02, ty, c });
  fxLoop();
}
function firework(x, top, c) {
  fxInit();
  rocket(x, Math.max(FX.H * 0.12, (top || FX.H * 0.3) - 40), c || "#ffd678");
}
function celebrate(x) {
  fxInit();
  rocket(x, FX.H * 0.18, "#ffd678");
  setTimeout(() => {
    rocket(FX.W * 0.1, FX.H * 0.22, "#3fe0c5");
    rocket(FX.W * 0.9, FX.H * 0.22, "#ff8a6e");
  }, 350);
  setTimeout(() => {
    rocket(FX.W * 0.22, FX.H * 0.15, "#c9b6ff");
    rocket(FX.W * 0.78, FX.H * 0.15, "#ffd678");
  }, 800);
  burst(140);
}
function setLoop(key, on) {
  if (on === FX[key]) return;
  FX[key] = on;
  if (on) {
    fxInit();
    fxLoop();
  }
}

// ---- Visningen ----

let ovKey = null;
function renderOverlay(v) {
  const scr = $("screen");
  const show = !v.locked && v.present;
  const why = !show && v.reason;
  const e = show ? v.present : why ? { id: v.reason.id, title: v.reason.title, by: v.reason.by, fileType: v.reason.fileType } : null;
  scr.classList.toggle("presenting", !!e);
  if (!e) {
    if (ovKey) {
      ovKey = null;
      $("ovMedia").replaceChildren();
    }
    return;
  }
  const mode = show ? "show" : "why";
  $("ov").className = `ov ${mode}`;
  $("ovTitle").textContent = e.title;
  $("ovBy").textContent = e.by;
  if (show) {
    $("ovKick").textContent = `${v.catName} · bidrag ${v.presentIndex + 1} av ${v.count}`;
    $("ovWhy").replaceChildren();
    $("ovSoon").textContent = "";
  } else {
    $("ovKick").textContent = v.reasonKick;
    $("ovWhy").replaceChildren(...v.reason.texts.filter((t) => t.text).map((t) => el("div", { class: "gw" }, el("b", { text: t.group }), `«${t.text}»`)));
    $("ovSoon").textContent = "Poengene kommer …";
  }
  // Under presentasjonen står QR-koden og koden for salen i hjørnet, så salen kan gjøre klar mobilen (beslutning 0009)
  const sk = show && v.hallCode ? `q${v.hallCode}` : "";
  if ($("ovSide").dataset.k !== sk) {
    $("ovSide").dataset.k = sk;
    $("ovSide").replaceChildren(...(sk ? [el("div", { class: "qrc" }, el("img", { src: `/skjerm/qr.svg?k=${v.hallCode}`, alt: "QR-kode til stemmesiden" }), el("span", {}, "Stem snart", el("br"), el("b", { text: fmtHall(v.hallCode) })))] : []));
  }
  const key = `${e.id}|${mode}`;
  if (ovKey === key) return;
  ovKey = key;
  const box = $("ovMedia");
  box.className = `ovm${v.cat === "reels" ? " reels" : ""}`;
  box.replaceChildren();
  blobUrl(e.id).then((src) => {
    if (ovKey !== key) return;
    const media = String(e.fileType).startsWith("image/") ? el("img", { src, alt: "" })
      : mode === "show" ? el("video", { src, controls: "", autoplay: "", playsinline: "" }) : el("video", { src, muted: "", autoplay: "", loop: "", playsinline: "" });
    box.replaceChildren(media);
  }).catch(() => {
    if (ovKey === key) box.replaceChildren(el("div", { class: "ovnote", text: "Filen kunne ikke vises." }));
  });
}

const nodes = {};
let boardKey = null;
function chip(node, val) {
  const was = node.dataset.v || "";
  const now = ptxt(val);
  node.textContent = now || "0";
  node.classList.toggle("empty", !now);
  if (now && now !== was) {
    node.classList.remove("pop");
    void node.offsetWidth;
    node.classList.add("pop");
  }
  node.dataset.v = now;
}

// Overskriften over kolonnene: én kolonne per jurygruppe når de gir poeng gruppe for gruppe (juryCols), med gruppen som
// gir poeng nå markert, ellers én Jury-kolonne som i prototypen. Antallet juryer styrer kolonnene i screen.css (--jc).
let colsKey = null;
function renderCols(v) {
  const jc = v.juryCols ?? [];
  const key = jc.map((g) => `${g.id}:${g.name}:${g.on ? 1 : 0}`).join("|");
  if (key === colsKey) return;
  colsKey = key;
  const b = $("board");
  for (const cols of colsRow.querySelectorAll(".cols")) {
    const head = jc.length ? jc.map((g) => el("span", { class: g.on ? "cj-h on" : "cj-h", text: g.name, title: g.name })) : [el("span", { text: "Jury" })];
    cols.replaceChildren(el("span", { text: "Plass" }), el("span"), el("span", { text: "Bidrag" }), ...head, el("span", { text: "Internett" }), el("span", { text: "Salen" }), el("span", { text: "Sum" }));
  }
  for (const node of [colsRow, b]) {
    node.classList.toggle("jcols", jc.length > 1);
    if (jc.length > 1) node.style.setProperty("--jc", String(jc.length));
    else node.style.removeProperty("--jc");
  }
}

function renderBoard(v) {
  renderCols(v);
  const jc = v.juryCols ?? [];
  const L = v.last;
  const ann = v.ann;
  const a = $("sAnn");
  a.replaceChildren(...(ann.chip ? [el("span", { class: `chip ${ann.chip.kind}`, text: ptxt(ann.chip.value) })] : []), ann.text, ...(ann.mult ? [" ", el("small", { class: "mult", text: ann.mult })] : []));
  const w = $("sWhy");
  if (Array.isArray(ann.why)) w.replaceChildren(...ann.why.map((x) => el("span", { class: "gl" }, el("b", { text: `${x.group}:` }), ` ${x.text}`)));
  else w.textContent = ann.why ?? "";
  const b = $("board");
  const key = `${v.cat}|${jc.map((g) => g.id).join(",")}|${v.rows.map((r) => r.id).join(",")}`;
  if (boardKey !== key) {
    b.replaceChildren();
    for (const id in nodes) delete nodes[id];
    boardKey = key;
  }
  b.style.height = `${Math.max(0, v.rows.length * 76 - 8)}px`;
  const entry = Object.fromEntries(v.entries.map((e) => [e.id, e]));
  v.rows.forEach((r, i) => {
    let n = nodes[r.id];
    if (!n) {
      n = el("div", { class: "row" },
        el("div", { class: "bar" }), el("span", { class: "rk d" }), el("span", { class: "th" }, thumb(entry[r.id])),
        el("span", { class: "tt" }, el("b"), el("small")),
        ...(jc.length ? jc.map((g) => el("span", { class: "chip cj empty", "data-g": g.id })) : [el("span", { class: "chip cj empty" })]),
        el("span", { class: "chip cw empty" }), el("span", { class: "chip cp empty" }), el("span", { class: "tot d" }));
      b.append(n);
      nodes[r.id] = n;
    }
    n.querySelector("b").textContent = r.title;
    n.querySelector("small").textContent = r.by;
    n.style.setProperty("--i", i);
    n.querySelector(".rk").textContent = i + 1;
    if (jc.length) {
      // Juryene som ikke gir poeng nå, dempes mens juryen gir poeng
      const active = jc.find((g) => g.on)?.id;
      for (const node of n.querySelectorAll(".cj[data-g]")) {
        chip(node, r.juryBy?.[node.dataset.g] ?? null);
        node.classList.toggle("dim", !!active && node.dataset.g !== active);
      }
    } else chip(n.querySelector(".cj"), r.jury);
    chip(n.querySelector(".cw"), r.web);
    chip(n.querySelector(".cp"), r.hall);
    n.querySelector(".tot").textContent = ptxt(r.total);
    n.querySelector(".bar").style.width = `${Math.min(100, (r.total / 120) * 100)}%`;
    n.classList.toggle("hit", !!(L && (L.ids ? L.ids.includes(r.id) : L.id === r.id) && v.phase !== "done"));
    n.classList.toggle("win", v.phase === "done" && i === 0);
  });
}

// Premiene for en plass: flere skilles med «+» (innstillingene), og sponsoren står i parentes. Hovedpremien vises som
// før, de andre i mindre skrift under (beslutning 0009).
function prizeEls(prize) {
  const parts = String(prize || "").split(/\s+\+\s+/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return [];
  return [el("span", { class: "pz", text: parts[0] }), ...(parts.length > 1 ? [el("span", { class: "pz2", text: `+ ${parts.slice(1).join(" + ")}` })] : [])];
}

let podKey = "";
let podPrev = 0;
function renderPodium(v) {
  const top = v.podium;
  const mx = top.length;
  const pod = v.pod;
  const key = `${v.cat}|${pod}|${top.map((p) => p.id).join(",")}|${v.prizes.join("|")}`;
  if (key === podKey) return;
  podKey = key;
  const prev = podPrev;
  podPrev = pod;
  const shown = (pl) => pl > mx - pod;
  $("pods").replaceChildren(...[2, 1, 3].filter((pl) => pl <= mx).map((pl) => {
    const r = top.find((p) => p.place === pl);
    const on = shown(pl);
    const fresh = on && pod > prev && pl === mx - pod + 1;
    const prize = v.prizes[pl - 1];
    const inner = on ? [el("div", { class: "pt" }, thumb(r)), el("h4", { text: r.title }), el("span", { class: "pb", text: r.by }), el("span", { class: "pp", text: `${ptxt(r.total)} poeng` }), ...prizeEls(prize)] : [];
    return el("div", { class: `pod p${pl} ${on ? (fresh ? "on lit" : "lit") : "off"} ${pl === 1 && pod >= mx ? "full" : ""}`, "data-pl": String(pl) }, el("div", { class: "pcard" }, ...inner), el("div", { class: "pblock", text: String(pl) }));
  }));
  if (pod > prev) {
    const pl = mx - pod + 1;
    requestAnimationFrame(() => {
      const rc = document.querySelector(`.pod[data-pl="${pl}"] .pt`)?.getBoundingClientRect();
      const x = rc ? rc.left + rc.width / 2 : innerWidth / 2;
      if (pl === 1) celebrate(x);
      else {
        // Konfetti på hver plass, mest på vinneren (beslutning 0009)
        firework(x, rc ? rc.top : innerHeight * 0.3, pl === 2 ? "#e6eaf2" : "#e9a56f");
        burst(pl === 2 ? 90 : 60);
      }
    });
  }
}

let awKey = "";
function renderAll(v) {
  const allDone = v.winners.every((k) => k.done);
  $("awBrand").textContent = `HPGT · Foto- og videokonkurransen ${v.year}`;
  $("awTitle").textContent = allDone ? "Gratulerer til alle vinnerne!" : "Vinnerne så langt";
  const key = `aw${v.winners.map((k) => (k.done ? k.top.map((t) => t.id).join() : "-")).join("|")}${JSON.stringify(v.allPrizes)}`;
  if (awKey === key) return;
  const was = awKey;
  awKey = key;
  const MED = ["#ffd678", "#d9dde6", "#e0a675"];
  $("awGrid").replaceChildren(...v.winners.map((k) => (!k.done
    ? el("div", { class: "awcol" }, el("h3", { text: k.name }), el("p", { class: "weights", text: "Ikke kåret ennå" }))
    : el("div", { class: "awcol" }, el("h3", { text: k.name }), ...k.top.map((r, i) => {
      const m = el("span", { class: "m", text: String(i + 1) });
      m.style.background = MED[i];
      return el("div", { class: "awrow" }, m, el("span", { class: "t" }, thumb(r)), el("span", {}, el("b", { text: r.title }), el("small", { text: r.by })), el("span", { class: "s", text: ptxt(r.total) }));
    })))));
  // Premiegiverne: sponsoren i parentes bak premien (beslutning 0009), eller «… fra X» som før
  const givers = [...new Set(Object.values(v.allPrizes).flat().flatMap((x) => [...String(x || "").matchAll(/\(([^)]+)\)/g)].map((m) => m[1].trim()).concat(String(x || "").match(/\bfra\s+([^()+]+)$/i)?.[1]?.trim() ?? [])).filter(Boolean))];
  const lines = [];
  if (allDone && v.juries.length) lines.push([`Takk til ${v.juries.length > 1 ? "juryene" : "juryen"}: `, v.juries]);
  if (allDone && givers.length) lines.push(["Takk til premiegiverne: ", givers]);
  const thanks = [];
  for (const [lead, names] of lines) {
    thanks.push(lead);
    names.forEach((nm, i) => thanks.push(...(i ? [", "] : []), el("b", { text: nm })));
    thanks.push(".", el("br"));
  }
  if (allDone) thanks.push("Og takk til alle som sendte inn bidrag og stemte!");
  $("awThanks").replaceChildren(...thanks);
  if (allDone && !was.startsWith("aw")) burst(200);
}

function render(v) {
  view = v;
  for (const f of v.files) versions.set(f.id, f.v ?? "");
  const scr = $("screen");
  const title = `Foto- og videokonkurransen ${v.year}`;
  $("sBrand").textContent = `HPGT · ${title}`;
  $("sCat").textContent = v.catName;
  $("sSub").textContent = v.sub;
  $("sPhase").textContent = v.phaseText;
  const rest = v.categories.some((k) => k.included && (k.phase === "ready" || k.phase === "open"));
  $("sJoinLine").replaceChildren(...(v.locked && rest && v.hallCode ? [`Neste kategori: ${voteHost()} · kode `, el("b", { text: fmtHall(v.hallCode) })] : []));
  $("sOffline").textContent = online ? "" : "Frakoblet nett: presentasjonen fortsetter, stemming på mobil virker ikke";
  const closeLeft = v.phase === "open" && v.closeAt ? Math.max(0, v.closeAt - Date.now()) : null;
  $("sCorner").replaceChildren(...(v.hallCode && !v.locked ? [`${voteHost()} · kode `, el("b", { text: fmtHall(v.hallCode) }),
    ...(v.phase === "open" && v.closeAt ? [" · ", el("b", { text: closeLeft > 0 ? `stenger om ${mmss(closeLeft)}` : "stemmingen er stengt" })] : []),
    ...(v.phase === "open" ? [` · ${v.hallVotes}${v.voters ? ` av ${v.voters}` : ""} har stemt`] : [])] : []));
  $("sW").replaceChildren(el("b", { text: `Jury ×${v.weightsText.j}` }), " · ", el("i", { text: `Salen ×${v.weightsText.p}` }), " · ", el("u", { text: `Internett ×${v.weightsText.w}` }), el("br"), `${v.hallVotes} stemmer i salen · ${v.webVotes} på nett`);
  const pre = !v.locked;
  $("sOpen").style.display = pre ? "" : "none";
  $("sBoard").style.display = pre ? "none" : "";
  $("sNext").textContent = v.pause ? "Fjern pauseskjermen" : v.label;
  $("sNext").disabled = v.label === "Kåringen er ferdig" || !v.count;
  $("sPrev").style.display = pre && (v.presentIndex >= 0 || v.presented) ? "" : "none";

  // Pallen og alle vinnere
  const pod = v.phase === "done" ? v.pod : 0;
  const aw = !!v.showAll;
  const podOn = pod > 0 && !aw;
  scr.classList.toggle("podiuming", podOn);
  if (podOn) {
    renderPodium(v);
    $("sAnn").textContent = "";
  } else {
    podKey = "";
    podPrev = 0;
  }
  $("sAll").textContent = aw ? "Skjul alle vinnere" : "Alle vinnere";
  scr.classList.toggle("allwinning", aw);
  if (aw) renderAll(v);
  else awKey = "";
  setLoop("amb", aw && v.winners.some((k) => k.done));
  setLoop("fw", podOn && pod >= v.podium.length);

  // Pause og stor QR-kode
  scr.classList.toggle("pausing", !!v.pause);
  $("pBrand").textContent = `HPGT · ${title}`;
  const nx = v.phase !== "done" ? v.catName : v.categories.find((k) => k.included && (k.phase === "ready" || k.phase === "open"))?.name;
  $("pSub").textContent = nx ? `${v.phase !== "done" && v.locked ? "Vi fortsetter med" : "Neste"}: ${nx}` : "";
  const joining = !!v.showJoin && !!v.hallCode;
  scr.classList.toggle("joining", joining);
  $("sJoin").textContent = joining ? "Skjul QR-kode" : "Vis QR-kode";
  if (joining) {
    const k = `q${v.hallCode}`;
    if ($("jQr").dataset.k !== k) {
      $("jQr").dataset.k = k;
      $("jQr").replaceChildren(el("img", { src: `/skjerm/qr.svg?k=${v.hallCode}`, alt: "QR-kode til stemmesiden" }));
    }
    $("jUrl").textContent = voteHost();
    $("jCode").textContent = fmtHall(v.hallCode);
    $("jConn").textContent = v.voters ? `${v.voters} tilkoblet` : "Ingen tilkoblet ennå";
  }
  // Takk til juryen og sponsorene: logoene i et rutenett som tåler mange små sponsorer
  // Pause og stor QR-kode vises over takkeskjermen
  const thanking = !!v.showThanks && !v.pause && !v.showJoin && v.sponsors.length + v.thanksJury.length > 0;
  scr.classList.toggle("thanking", thanking);
  if (thanking) renderThanks(v, title);
  else thKey = "";
  renderOverlay(v);
  if (pre) {
    countdown();
    $("sCount").textContent = v.phase === "open" ? v.hallVotes : v.voters;
    $("sCountTxt").textContent = v.phase === "open" ? (v.voters ? `av ${v.voters} tilkoblet har stemt` : "stemmer") : "tilkoblet";
    $("sHall").textContent = v.hallCode ? fmtHall(v.hallCode) : "––– –––";
    $("sCallH").textContent = v.phase === "open" ? "Stem på din favoritt" : "Koble til nå";
    $("sCallP").replaceChildren(...(v.phase === "open" ? [] : ["Stemmingen åpner når bidragene er vist. "]), "Skann QR-koden, eller gå til ", el("b", { text: voteHost() }), " og skriv inn koden.");
    const qk = v.hallCode ? `q${v.hallCode}` : "none";
    if ($("sQr").dataset.k !== qk) {
      $("sQr").dataset.k = qk;
      $("sQr").replaceChildren(...(v.hallCode ? [el("img", { src: `/skjerm/qr.svg?k=${v.hallCode}`, alt: "QR-kode til stemmesiden" })] : []));
    }
    $("sMosaic").replaceChildren(...v.entries.map((e) => el("div", { class: "tile" }, el("div", { class: "a" }, thumb(e)), el("div", { class: "t" }, e.title, el("span", { text: e.by })))));
  } else renderBoard(v);
  requestAnimationFrame(fit);
  preload(v.files);
}

let thKey = "";
function renderThanks(v, title) {
  $("thBrand").textContent = `HPGT · ${title}`;
  const k = JSON.stringify([v.thanksJury, v.sponsors]);
  if (k === thKey) return;
  thKey = k;
  // Samme størrelse på rutene for juryen og sponsorene, og rutenettet krymper med antall rader så alt får plass
  const n = Math.max(v.sponsors.length, v.thanksJury.length);
  const cols = n <= 4 ? n : n <= 6 ? 3 : n <= 8 ? 4 : n <= 15 ? 5 : 6;
  const rows = Math.ceil(v.sponsors.length / cols) + Math.ceil(v.thanksJury.length / cols);
  const tile = (s) => el("div", { class: "tl" }, el("div", { class: `lg${s.white ? " wb" : ""}`, title: s.name },
    s.logo ? el("img", { src: s.logo, alt: s.name }) : el("span", { text: s.name })));
  for (const [grid, head, list] of [[$("thJury"), $("thJuryH"), v.thanksJury], [$("thGrid"), $("thSpH"), v.sponsors]]) {
    grid.style.setProperty("--n", String(cols));
    grid.style.setProperty("--r", String(rows));
    grid.hidden = head.hidden = !list.length;
    grid.replaceChildren(...list.map(tile));
  }
}

// ---- Mange bidrag: tavla og rutene krympes så alt får plass i vinduet ----
// Prototypen er laget for rundt ti bidrag på en stor skjerm. Med flere bidrag, eller på en mindre skjerm (iPad), ville
// tavla og rutene gått under kanten. Da skaleres de ned (zoom) til alt får plass over knappene. Får alt plass, er
// visningen som i prototypen.
const MIN_ZOOM = 0.35;
function fitHeight(node) {
  node.style.zoom = "";
  if (!node.offsetParent) return;
  const tools = document.querySelector(".stools");
  const reserve = (tools ? tools.offsetHeight + 18 : 0) + 32;
  const avail = innerHeight - reserve - node.getBoundingClientRect().top;
  // Er det nesten ikke plass igjen (smal skjerm der rutene ligger under QR-koden), rulles siden i stedet
  if (avail < 160) return;
  let z = 1;
  for (let i = 0; i < 6; i++) {
    const h = node.getBoundingClientRect().height;
    if (h <= avail + 1 || z <= MIN_ZOOM) break;
    z = Math.max(MIN_ZOOM, z * Math.max(0.6, avail / h));
    node.style.zoom = String(z);
  }
}
// Tavla: med mange bidrag i to kolonner (rangert nedover venstre kolonne, så høyre), og skalert ned (zoom) hvis det
// fortsatt ikke får plass. Overskriften over kolonnene dobles i to kolonner.
const colsRow = (() => {
  const cols = document.querySelector("#sBoard .cols");
  const row = el("div", { class: "colsrow" });
  cols.replaceWith(row);
  row.append(cols, cols.cloneNode(true));
  return row;
})();
const MIN_BOARD_ZOOM = 0.45;
function fitBoard() {
  const box = $("sBoard");
  const b = $("board");
  box.style.zoom = "";
  box.classList.remove("zoomed");
  b.classList.remove("two");
  colsRow.classList.remove("two");
  if (!b.offsetParent || !view?.rows?.length) return;
  const n = view.rows.length;
  const tools = document.querySelector(".stools");
  const avail = innerHeight - (tools ? tools.offsetHeight + 18 : 0) - 32 - box.getBoundingClientRect().top;
  if (avail < 160 || box.getBoundingClientRect().height <= avail + 1) return;
  if (n >= 10) {
    const half = Math.ceil(n / 2);
    b.classList.add("two");
    colsRow.classList.add("two");
    for (const row of b.children) {
      const i = Number(row.style.getPropertyValue("--i"));
      row.style.setProperty("--c", String(Math.floor(i / half)));
      row.style.setProperty("--r", String(i % half));
    }
    b.style.height = `${half * 76 - 8}px`;
  }
  const h = box.getBoundingClientRect().height;
  if (h <= avail + 1) return;
  const z = Math.max(MIN_BOARD_ZOOM, avail / h);
  box.classList.add("zoomed");
  box.style.setProperty("--z", String(z));
  box.style.zoom = String(z);
}
function fit() {
  fitHeight($("sMosaic"));
  fitBoard();
}
addEventListener("resize", () => requestAnimationFrame(fit));
document.addEventListener("fullscreenchange", () => requestAnimationFrame(fit));

function countdown() {
  clearInterval(tick);
  const box = $("sCdown");
  const update = () => {
    const v = view;
    if (!(v?.phase === "open" && v.closeAt)) return box.replaceChildren();
    const left = Math.max(0, v.closeAt - Date.now());
    box.replaceChildren(left > 0 ? mmss(left) : "Stengt", el("small", { text: left > 0 ? "til stemmingen stenger" : "takk for stemmene!" }));
    if (left <= 0) clearInterval(tick);
  };
  update();
  tick = setInterval(update, 250);
}

// Knappene under storskjermen (synlige for den som står ved PC-en)
$("sNext").addEventListener("click", () => command("next").catch(() => {}));
$("sPrev").addEventListener("click", () => command("prev").catch(() => {}));
$("sJoin").addEventListener("click", () => command("join").catch(() => {}));
$("sAll").addEventListener("click", () => command("all").catch(() => {}));
$("ovPrev").addEventListener("click", () => command("prev").catch(() => {}));
$("ovNext").addEventListener("click", () => command("next").catch(() => {}));
// Fullskjerm med Fullscreen API (også med webkit-prefiks på eldre iPad). Safari på iPhone har det bare for video, så
// der dekker storskjermen hele vinduet i stedet (#screen.full i screen.css).
const screenEl = $("screen");
const nativeFull = () => document.fullscreenElement || document.webkitFullscreenElement;
const fullState = () => $("sFull").setAttribute("aria-pressed", String(Boolean(nativeFull() || screenEl.classList.contains("full"))));
function fakeFull(on) {
  screenEl.classList.toggle("full", on);
  if (on) window.scrollTo(0, 0);
  fullState();
}
function full() {
  if (screenEl.classList.contains("full")) return fakeFull(false);
  if (nativeFull()) return void Promise.resolve((document.exitFullscreen || document.webkitExitFullscreen).call(document)).catch(() => {});
  const request = screenEl.requestFullscreen || screenEl.webkitRequestFullscreen;
  if (!request) return fakeFull(true);
  try {
    Promise.resolve(request.call(screenEl)).catch(() => fakeFull(true));
  } catch {
    fakeFull(true);
  }
}
document.addEventListener("fullscreenchange", fullState);
document.addEventListener("webkitfullscreenchange", fullState);
$("sFull").addEventListener("click", full);
document.addEventListener("keydown", (e) => {
  if ((e.key === "f" || e.key === "F") && !e.target.closest("input, textarea, select")) full();
});

connect(render, (ok) => {
  online = ok;
  if (view) render(view);
});
keys(() => {});
