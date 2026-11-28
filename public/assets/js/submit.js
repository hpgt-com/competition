// Innsending: sjekker filen i nettleseren, oppretter bidraget og laster opp filen i deler med fremdrift, pause og nye
// forsøk. Delene som er lastet opp, ligger på serveren, så opplastingen fortsetter der den stoppet, også etter at siden
// er lastet på nytt (velg samme fil). Ingen HTML settes fra strenger: alt bygges med DOM-metoder og textContent.
import { checkFile, formatBytes } from "./file-rules.js";

const form = document.getElementById("submit-form");
const fileInput = document.getElementById("file");
const checks = document.getElementById("file-check");
const button = document.getElementById("submit-button");
const progress = document.getElementById("progress");
const bar = document.getElementById("progress-bar");
const text = document.getElementById("progress-text");
const pauseButton = document.getElementById("pause-button");
const limits = { maxImageMB: Number(form.dataset.maxImageMb), maxVideoMB: Number(form.dataset.maxVideoMb) };
const RESUME_KEY = "competition-uploads";

const EXT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif", avif: "image/avif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
const fileType = (f) => f.type || EXT_TYPES[f.name.split(".").pop().toLowerCase()] || "";
const fileKey = (f) => `${f.name}|${f.size}|${f.lastModified}`;

let meta = null;
let paused = false;
let running = false;

function show(items) {
  checks.replaceChildren(
    ...items.map((i) => {
      const li = document.createElement("li");
      li.className = `check ${i.level}`;
      li.textContent = `${i.level === "ok" ? "OK" : i.level === "warn" ? "Merk" : "Feil"}: ${i.text}`;
      return li;
    }),
  );
}

// Lengde og størrelse leses lokalt, uten at filen sendes noe sted
async function readMeta(file) {
  const type = fileType(file);
  const m = { type, size: file.size, name: file.name };
  try {
    if (type.startsWith("image/")) {
      const bmp = await createImageBitmap(file);
      m.width = bmp.width;
      m.height = bmp.height;
      bmp.close();
    } else if (type.startsWith("video/")) {
      const url = URL.createObjectURL(file);
      try {
        const v = document.createElement("video");
        v.preload = "metadata";
        v.muted = true;
        await new Promise((res, rej) => {
          v.onloadedmetadata = res;
          v.onerror = rej;
          setTimeout(rej, 8000);
          v.src = url;
        });
        m.duration = Number.isFinite(v.duration) ? v.duration : undefined;
        m.width = v.videoWidth || undefined;
        m.height = v.videoHeight || undefined;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  } catch {
    // Kunne ikke leses i denne nettleseren: sjekkes av styret
  }
  return m;
}

const category = () => form.elements.category.value;

async function updateCheck() {
  const file = fileInput.files[0];
  if (!file) return show([]);
  if (!meta || meta.file !== file) meta = { file, ...(await readMeta(file)) };
  if (form.dataset.resume) return show([{ level: "ok", text: `${file.name}, ${formatBytes(file.size)}` }]);
  if (!category()) return show([{ level: "warn", text: `${file.name}, ${formatBytes(file.size)}. Velg kategori.` }]);
  show(checkFile({ ...meta, category: category() }, limits).items);
}

fileInput.addEventListener("change", updateCheck);
form.addEventListener("change", (e) => {
  if (e.target.name === "category") updateCheck();
});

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function status(msg, done, total) {
  bar.value = total ? Math.round((100 * done) / total) : 0;
  text.textContent = msg;
}

async function upload(file, id) {
  running = true;
  progress.hidden = false;
  form.hidden = true;
  const info = await api(`/api/entries/${id}/parts`);
  if (info.status !== "uploading") return finish(file);
  if (info.file.size !== file.size) throw new Error("Dette er ikke samme fil som du begynte å laste opp.");
  const done = new Set(info.done);
  const sizeOf = (n) => (n < info.parts ? info.partSize : file.size - info.partSize * (info.parts - 1));
  let bytes = [...done].reduce((a, n) => a + sizeOf(n), 0);
  for (let n = 1; n <= info.parts; n++) {
    if (done.has(n)) continue;
    for (let attempt = 0; ; attempt++) {
      while (paused) await sleep(300);
      status(`Laster opp ${formatBytes(bytes)} av ${formatBytes(file.size)} (del ${n} av ${info.parts})`, bytes, file.size);
      try {
        const start = (n - 1) * info.partSize;
        const part = file.slice(start, start + sizeOf(n));
        await api(`/api/entries/${id}/parts/${n}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: part });
        bytes += sizeOf(n);
        break;
      } catch (err) {
        if (err.status && err.status < 500 && err.status !== 408 && err.status !== 429) throw err;
        const wait = Math.min(30_000, 1000 * 2 ** attempt);
        status(`Nettet falt ut. Prøver igjen om ${Math.round(wait / 1000)} s …`, bytes, file.size);
        await Promise.race([sleep(wait), new Promise((r) => window.addEventListener("online", r, { once: true }))]);
      }
    }
  }
  status("Gjør ferdig …", file.size, file.size);
  await api(`/api/entries/${id}/complete`, { method: "POST" });
  return finish(file);
}

function finish(file) {
  save(fileKey(file), null);
  running = false;
  location.assign("/mine?sendt");
}

pauseButton.addEventListener("click", () => {
  paused = !paused;
  pauseButton.textContent = paused ? "Fortsett" : "Pause";
  if (paused) text.textContent = "Pause. Trykk «Fortsett» for å laste opp resten.";
});

window.addEventListener("beforeunload", (e) => {
  if (running) e.preventDefault();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  button.disabled = true;
  try {
    await updateCheck();
    const resumeId = form.dataset.resume || saved()[fileKey(file)];
    if (resumeId) {
      try {
        return await upload(file, resumeId);
      } catch (err) {
        if (err.status !== 404 && err.status !== 409) throw err;
        save(fileKey(file), null);
      }
    }
    const created = await api("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: category(),
        title: form.elements.title.value,
        description: form.elements.description.value,
        url: form.elements.url.value,
        consent: form.elements.consent.checked,
        file: { name: file.name, type: meta.type, size: file.size, width: meta.width, height: meta.height, duration: meta.duration },
      }),
    });
    save(fileKey(file), created.id);
    await upload(file, created.id);
  } catch (err) {
    running = false;
    form.hidden = false;
    progress.hidden = true;
    show([{ level: "bad", text: err.message }]);
    button.disabled = false;
  }
});

// Fortsett en opplasting fra «Mine bidrag»: bare filen trengs, resten er lagret
if (form.dataset.resume) {
  for (const el of form.querySelectorAll("fieldset, label, input, textarea")) {
    if (el !== fileInput && el.closest("label")?.htmlFor !== "file" && el.htmlFor !== "file") el.hidden = true;
    if ("required" in el && el !== fileInput) el.required = false;
  }
  checks.hidden = false;
  show([{ level: "warn", text: "Velg den samme filen igjen for å fortsette opplastingen." }]);
  button.textContent = "Fortsett opplastingen";
}
