// Innsending med én del per kategori, som #dForm i prototypen: deltakeren fyller ut én, to eller alle tre og sender inn
// samtidig. Hver fil sjekkes i nettleseren, og bidragene opprettes og lastes opp i deler etter hverandre, med fremdrift,
// pause, avbryt og nye forsøk. Delene som er lastet opp, ligger på serveren, så opplastingen fortsetter der den
// stoppet, også etter at siden er lastet på nytt (velg samme fil). Ingen HTML settes fra strenger: alt bygges med
// DOM-metoder og textContent.
import { checkFile, checkLink, formatBytes } from "./file-rules.js";
import { mp4Info } from "./mp4.js";

const $ = (id) => document.getElementById(id);
const form = $("dForm");
const msg = $("dMsg");
const send = $("dSend");
const box = $("dUp");
const pauseButton = $("dUpPause");
const cancelButton = $("dUpCancel");
const limits = { maxImageMB: Number(form.dataset.maxImageMb), maxVideoMB: Number(form.dataset.maxVideoMb), reelsMaxSec: Number(form.dataset.reelsMaxSec) };
const RESUME_KEY = "competition-uploads";
const NAMES = { foto: "Foto", film: "Film", reels: "Reels" };
const sections = [...form.querySelectorAll("fieldset.dsec")];
const full = new Set(sections.filter((fs) => fs.disabled).map((fs) => fs.dataset.dsec));
const cats = sections.map((fs) => fs.dataset.dsec);

const EXT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif", avif: "image/avif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
const fileType = (f) => f.type || EXT_TYPES[f.name.split(".").pop().toLowerCase()] || "";
const fileKey = (f) => `${f.name}|${f.size}|${f.lastModified}`;
const listNo = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} og ${a[a.length - 1]}`);
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const fmtLeft = (s) => {
  s = Math.max(1, Math.round(s));
  return s >= 3600 ? `${Math.floor(s / 3600)} t ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim() : `${s} s`;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Plassene til venstre åpner delen for kategorien (som i den klikkbare prototypen) ----

const pick = $("dPick");
const foot = $("dFoot");
const openButtons = [...document.querySelectorAll("[data-open]")];
function refreshOpen() {
  const open = sections.filter((fs) => !fs.hidden);
  if (pick) pick.hidden = open.length > 0;
  if (foot) foot.hidden = open.length === 0 && !msg.textContent;
  for (const b of openButtons) {
    const on = !$(`dSec-${b.dataset.open}`).hidden;
    b.classList.toggle("on", on);
    b.setAttribute("aria-expanded", String(on));
  }
}
for (const b of openButtons) {
  b.addEventListener("click", () => {
    const fs = $(`dSec-${b.dataset.open}`);
    fs.hidden = false;
    refreshOpen();
    fs.querySelector("input")?.focus();
  });
}
for (const b of document.querySelectorAll("[data-close]")) {
  b.addEventListener("click", () => {
    const fs = $(`dSec-${b.dataset.close}`);
    for (const input of fs.querySelectorAll("input")) input.value = "";
    show(b.dataset.close, null);
    checks[b.dataset.close] = null;
    fs.hidden = true;
    refreshOpen();
  });
}
// Dra og slipp på feltet for filen
for (const drop of document.querySelectorAll(".drop")) {
  drop.addEventListener("dragover", () => drop.classList.add("over"));
  for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, () => drop.classList.remove("over"));
}

// ---- Sjekken av filen, per kategori (#dInfo-<kategori>) ----

const checks = {};

function show(cat, items) {
  const list = $(`dInfo-${cat}`);
  list.hidden = !items;
  list.replaceChildren(
    ...(items ?? []).map((i) => {
      const li = document.createElement("li");
      // Merket (✓, ! eller ✕) kommer fra .finfo i site.css, som i prototypen
      li.className = i.level === "info" ? "stat" : i.level;
      li.textContent = i.text;
      return li;
    }),
  );
}

// Lengde og størrelse leses lokalt, uten at filen sendes noe sted
async function readMeta(file) {
  const m = { type: fileType(file), size: file.size, name: file.name };
  try {
    if (m.type.startsWith("image/")) {
      const bmp = await createImageBitmap(file);
      m.width = bmp.width;
      m.height = bmp.height;
      bmp.close();
    } else if (m.type === "video/mp4" || m.type === "video/quicktime") {
      // Leses fra filen, uten avspilling og uten blob:-adresse
      const info = await mp4Info((start, end) => file.slice(start, end).arrayBuffer(), file.size);
      if (info) Object.assign(m, info);
    }
  } catch {
    // Kunne ikke leses i denne nettleseren: sjekkes av arrangøren
  }
  return m;
}

async function analyze(cat, file) {
  const meta = await readMeta(file);
  if (form.dataset.resume) {
    const same = Number(form.dataset.resumeSize) === file.size;
    return { file, meta, ok: same, items: [same ? { level: "ok", text: `${file.name}, ${formatBytes(file.size)}` } : { level: "bad", text: "Dette er ikke samme fil som du begynte å laste opp." }] };
  }
  const r = checkFile({ ...meta, category: cat }, limits);
  if (file.size > 50e6) r.items.push({ level: "info", text: `Opplastingen tar ca. ${fmtLeft((file.size * 8) / 10e6)} på mobilnett og ${fmtLeft((file.size * 8) / 40e6)} på wifi. Bruk gjerne wifi.` });
  return { file, meta, ...r };
}

for (const cat of cats) {
  const input = $(`dFile-${cat}`);
  input.addEventListener("change", async () => {
    const file = input.files[0];
    checks[cat] = null;
    if (!file) return show(cat, null);
    show(cat, [{ level: "info", text: "Sjekker filen …" }]);
    const r = await analyze(cat, file);
    if (input.files[0] !== file) return;
    checks[cat] = r;
    show(cat, r.items);
  });
}

// ---- Opplastingen (#dUp) ----

const saved = () => {
  try {
    return JSON.parse(localStorage.getItem(RESUME_KEY) || "{}");
  } catch {
    return {};
  }
};
const save = (key, id) => {
  const all = saved();
  if (id) all[key] = id;
  else delete all[key];
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify(all));
  } catch {
    // Privat modus: opplastingen kan likevel fortsette fra «Mine bidrag»
  }
};

async function api(path, options = {}) {
  const res = await fetch(path, { credentials: "same-origin", ...options });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `Feil ${res.status}`), { status: res.status });
  return body;
}

let up = null;
let wakeLock = null;

function lockForm(on) {
  for (const fs of sections) fs.disabled = on || full.has(fs.dataset.dsec);
  if ($("dC1")) $("dC1").disabled = on;
  send.disabled = on;
}

function render() {
  if (!up) return;
  const el = Math.max(0.001, (Date.now() - up.t0 - up.pausedMs) / 1000);
  const speed = (up.done - up.start) / el;
  const part = Math.min(up.parts, up.partsDone + 1);
  const bar = $("dUpBar");
  bar.value = up.total ? Math.round((1000 * up.done) / up.total) : 0;
  $("dUpName").textContent = up.name;
  $("dUpPct").textContent = `${Math.floor(bar.value / 10)} %`;
  $("dUpTxt").textContent = up.finished
    ? `Ferdig: ${formatBytes(up.total)} lastet opp på ${fmtLeft(el)}.`
    : up.paused
      ? `Pause. ${up.partsDone} av ${up.parts} deler er ferdige og lagret, og opplastingen fortsetter fra del ${up.partsDone + 1}.`
      : up.wait || `${formatBytes(up.done)} av ${formatBytes(up.total)} · ${((speed * 8) / 1e6).toFixed(1).replace(".", ",")} Mbit/s · ca. ${fmtLeft((up.total - up.done) / Math.max(1, speed))} igjen · del ${part} av ${up.parts}`;
  $("dUpNote").textContent = up.finished ? "" : `Hold siden åpen til opplastingen er ferdig${wakeLock ? ". Skjermen holdes våken." : "."} Mister du nettet, fortsetter den fra siste del. Lukker du siden, kan du velge samme fil igjen og fortsette der du slapp.`;
  pauseButton.textContent = up.paused ? "Fortsett" : "Pause";
  pauseButton.hidden = cancelButton.hidden = up.finished;
}

const cancelled = () => Object.assign(new Error("cancel"), { cancel: true });

async function waitWhilePaused() {
  while (up.paused) {
    if (up.cancel) throw cancelled();
    await sleep(200);
  }
  if (up.cancel) throw cancelled();
}

async function upload(file, id, name) {
  const info = await api(`/api/entries/${id}/parts`);
  if (info.status !== "uploading") return;
  if (info.file.size !== file.size) throw new Error("Dette er ikke samme fil som du begynte å laste opp.");
  const done = new Set(info.done);
  const sizeOf = (n) => (n < info.parts ? info.partSize : file.size - info.partSize * (info.parts - 1));
  const bytes = [...done].reduce((a, n) => a + sizeOf(n), 0);
  up = { id, name, total: file.size, done: bytes, start: bytes, parts: info.parts, partsDone: done.size, t0: Date.now(), pausedMs: 0, paused: false, wait: "", finished: false, cancel: false };
  box.hidden = false;
  const tick = setInterval(() => {
    if (up?.paused) up.pausedMs += 500;
    render();
  }, 500);
  try {
    for (let n = 1; n <= info.parts; n++) {
      if (done.has(n)) continue;
      for (let attempt = 0; ; attempt++) {
        await waitWhilePaused();
        render();
        try {
          const start = (n - 1) * info.partSize;
          up.abort = new AbortController();
          await api(`/api/entries/${id}/parts/${n}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file.slice(start, start + sizeOf(n)), signal: up.abort.signal });
          up.done += sizeOf(n);
          up.partsDone++;
          up.wait = "";
          break;
        } catch (err) {
          if (up.cancel) throw cancelled();
          if (err.status && err.status < 500 && err.status !== 408 && err.status !== 429) throw err;
          const wait = Math.min(30_000, 1000 * 2 ** attempt);
          up.wait = `Nettet falt ut under del ${n}. Prøver igjen om et øyeblikk, ingenting av det som er lastet opp går tapt.`;
          render();
          await Promise.race([sleep(wait), new Promise((r) => window.addEventListener("online", r, { once: true }))]);
        }
      }
    }
    await waitWhilePaused();
    await api(`/api/entries/${id}/complete`, { method: "POST" });
    up.finished = true;
    render();
  } finally {
    clearInterval(tick);
  }
}

pauseButton.addEventListener("click", () => {
  if (!up || up.finished) return;
  up.paused = !up.paused;
  render();
});

// To trykk, som twoStep i prototypen
let armed = null;
cancelButton.addEventListener("click", () => {
  if (!up || up.finished) return;
  if (!armed) {
    const orig = cancelButton.textContent;
    cancelButton.textContent = "Trykk igjen for å bekrefte";
    armed = setTimeout(() => {
      cancelButton.textContent = orig;
      armed = null;
    }, 5000);
    return;
  }
  clearTimeout(armed);
  armed = null;
  cancelButton.textContent = "Avbryt";
  up.cancel = true;
  up.abort?.abort();
});

window.addEventListener("beforeunload", (e) => {
  if (up && !up.finished) e.preventDefault();
});

// Et avbrutt bidrag trekkes tilbake, så det ikke står igjen som «Ikke ferdig lastet opp»
const withdraw = (id) => fetch(`/mine/${id}/trekk`, { method: "POST", credentials: "same-origin", redirect: "manual" }).catch(() => {});

async function wake(on) {
  try {
    if (on && navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}

// ---- Innsendingen ----

// Meldingen står øverst på siden, langt over knappen på mobil, så den rulles fram og får fokus
function say(lines) {
  msg.replaceChildren(...[].concat(lines).flatMap((t, i) => (i ? [document.createElement("br"), t] : [t])));
  msg.classList.toggle("bad", msg.textContent !== "");
  if (!msg.textContent) return;
  msg.setAttribute("role", "alert");
  msg.focus({ preventScroll: true });
  msg.scrollIntoView({ block: "center" });
}

function loginLink() {
  const a = document.createElement("a");
  a.href = "/delta?neste=/mine";
  a.textContent = "Logg inn på nytt";
  return a;
}

async function collect() {
  const secs = [];
  const errs = [];
  for (const cat of cats) {
    const fs = sections.find((s) => s.dataset.dsec === cat);
    if (fs.disabled || fs.hidden) continue;
    const n = NAMES[cat];
    const title = $(`dT-${cat}`)?.value.trim() ?? "";
    const url = $(`dUrl-${cat}`)?.value.trim() ?? "";
    const file = $(`dFile-${cat}`).files[0];
    if (!title && !url && !file) continue;
    if (!form.dataset.resume) {
      if (!title) errs.push(`${n}: skriv inn en tittel.`);
      const linkError = checkLink(cat, url);
      if (linkError) errs.push(`${n}: ${lower(linkError)}.`);
    }
    if (!file) errs.push(`${n}: last opp ${cat === "foto" ? "bildet i full oppløsning" : "originalfilen"}.`);
    else {
      if (!checks[cat] || checks[cat].file !== file) checks[cat] = await analyze(cat, file);
      show(cat, checks[cat].items);
      if (!checks[cat].ok) errs.push(`${n}: filen oppfyller ikke kravene. Se det som er merket med ✕.`);
    }
    secs.push({ cat, title, url, file });
  }
  if (!secs.length) return { errs: ["Fyll ut minst én kategori."] };
  if ($("dC1") && !$("dC1").checked) errs.push("Du må godta reglene og personvernerklæringen.");
  return { secs, errs };
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (up && !up.finished) return;
  send.disabled = true;
  const { secs, errs } = await collect();
  send.disabled = false;
  if (errs.length) return say(errs);
  say("");
  lockForm(true);
  await wake(true);
  const done = [];
  for (const [i, x] of secs.entries()) {
    const name = secs.length > 1 ? `${NAMES[x.cat]}, fil ${i + 1} av ${secs.length}: ${x.file.name}` : x.file.name;
    let id = form.dataset.resume || saved()[fileKey(x.file)];
    try {
      if (id) {
        try {
          await upload(x.file, id, name);
        } catch (err) {
          if (err.status !== 404 && err.status !== 409) throw err;
          save(fileKey(x.file), null);
          id = null;
        }
      }
      if (!id) {
        const { meta } = checks[x.cat];
        const created = await api("/api/entries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: x.cat,
            title: x.title,
            url: x.url,
            consent: $("dC1").checked,
            file: { name: x.file.name, type: meta.type, size: x.file.size, width: meta.width, height: meta.height, duration: meta.duration },
          }),
        });
        id = created.id;
        save(fileKey(x.file), id);
        await upload(x.file, id, name);
      }
      save(fileKey(x.file), null);
      done.push(x.cat);
    } catch (err) {
      const sent = done.map((c) => NAMES[c].toLowerCase());
      if (err.cancel) {
        if (id && !form.dataset.resume) {
          await withdraw(id);
          save(fileKey(x.file), null);
        }
        say(sent.length ? `Opplastingen ble avbrutt. Bidragene i ${listNo(sent)} er sendt inn, resten ikke.` : "Opplastingen ble avbrutt. Ingenting er sendt inn.");
      } else {
        if (err.status === 401) say(["Du er logget ut. Det som er lastet opp, er lagret. Logg inn og velg samme fil for å fortsette.", loginLink()]);
        else say([`${NAMES[x.cat]}: ${lower(err.message).replace(/\.$/, "")}.`, ...(sent.length ? [`Bidragene i ${listNo(sent)} er sendt inn.`] : [])]);
      }
      up = null;
      box.hidden = true;
      lockForm(false);
      await wake(false);
      return;
    }
  }
  await wake(false);
  up = null;
  location.assign(`/mine?sendt=${done.join(",")}`);
});
