// Kravene til filene, felles for nettleseren (sjekk før opplasting) og Workeren (sjekk av det nettleseren oppgir).
// Samme regler som analyzeFile i reference/prototype.html. Lengde og oppløsning leses i nettleseren og kontrolleres
// av arrangøren ved godkjenning. Bygget kopierer fila til dist/assets/js/, så begge bruker samme kode.

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/avif"];
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
export const MB = 1_000_000;

export const KIND = { foto: "image", film: "video", reels: "video" };
export const DURATION = { film: [60, 180], reels: [15, 90] };
// Grensene for lengden. Reels: maks fra innstillingen reelsMaxSec når den er med i limits.
const durationFor = (category, limits) => (category === "reels" && Number.isInteger(limits.reelsMaxSec) ? [DURATION.reels[0], limits.reelsMaxSec] : DURATION[category]);

// meta: { category, type, size, width?, height?, duration? }. limits: { maxImageMB, maxVideoMB, reelsMaxSec? }.
// Gir { ok, items: [{ level: "ok" | "warn" | "bad", text }] }. ok er false når noe er «bad».
export function checkFile(meta, limits) {
  const items = [];
  const add = (level, text) => items.push({ level, text });
  const kind = KIND[meta.category];
  if (!kind) return { ok: false, items: [{ level: "bad", text: "Ukjent kategori" }] };
  const types = kind === "image" ? IMAGE_TYPES : VIDEO_TYPES;
  if (!types.includes(meta.type)) {
    add("bad", kind === "image" ? "Filen må være et bilde (JPEG, PNG, WebP, HEIC eller AVIF)" : "Filen må være en video (MP4, MOV eller WebM)");
    return { ok: false, items };
  }
  const max = (kind === "image" ? limits.maxImageMB : limits.maxVideoMB) * MB;
  if (!Number.isInteger(meta.size) || meta.size <= 0) add("bad", "Filen er tom");
  else add(meta.size <= max ? "ok" : "bad", `${meta.name ? `${meta.name}, ` : ""}${formatBytes(meta.size)}${meta.size > max ? ` (maks ${formatBytes(max)})` : ""}`);

  const w = meta.width;
  const h = meta.height;
  if (kind === "video") {
    const [lo, hi] = durationFor(meta.category, limits);
    const d = meta.duration;
    if (typeof d === "number" && d > 0) {
      const text = d >= 60 ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, "0")} min` : `${Math.round(d)} s`;
      // Lengden vises avrundet til hele sekunder, så den sammenlignes også slik (45,4 s er 45 s)
      const r = Math.round(d);
      add(r >= lo && r <= hi ? "ok" : "bad", `Lengde ${text} (skal være ${meta.category === "reels" ? `${lo}–${hi} sekunder` : "1–3 minutter"})`);
    } else add("warn", "Lengden kunne ikke leses. Den sjekkes av arrangøren.");
    if (w && h) {
      const portrait = h > w;
      const near = Math.abs(Math.max(w, h) / Math.min(w, h) - 16 / 9) < 0.08;
      const want = meta.category === "reels" ? portrait : !portrait;
      add(want && near ? "ok" : want ? "warn" : "bad", `${w}×${h}, ${portrait ? "stående" : "liggende"} (skal være ${meta.category === "reels" ? "9:16 stående" : "16:9 liggende"})`);
      add(Math.min(w, h) >= 1080 ? "ok" : "bad", `Oppløsning ${Math.min(w, h)}p (minst 1080p)`);
    }
  } else if (w && h) {
    const big = Math.max(w, h) >= 2000;
    add(big ? "ok" : "warn", `${w}×${h} piksler${big ? "" : ", lav oppløsning for storskjermen"}`);
  } else add("warn", "Bildet kunne ikke leses i nettleseren. Det sjekkes av arrangøren.");
  return { ok: !items.some((i) => i.level === "bad"), items };
}

export function formatBytes(b) {
  return b >= 1e9 ? `${(b / 1e9).toFixed(1).replace(".", ",")} GB` : `${Math.max(0.1, b / 1e6).toFixed(b < 1e7 ? 1 : 0).replace(".", ",")} MB`;
}

// Lenken til bidraget, som i prototypen: valgfri for foto, YouTube for film og Instagram for reels. Bare https.
export function checkLink(category, url) {
  if (!url) return category === "foto" ? null : `Legg inn lenken til ${category === "film" ? "YouTube" : "Instagram"} (https://)`;
  let u;
  try {
    u = new URL(url);
  } catch {
    return "Lenken må starte med https://";
  }
  if (u.protocol !== "https:") return "Lenken må starte med https://";
  const host = u.hostname.replace(/^www\./, "");
  if (category === "film" && !["youtube.com", "youtu.be", "m.youtube.com"].includes(host)) return "Film skal lenke til YouTube";
  if (category === "reels" && host !== "instagram.com") return "Reels skal lenke til Instagram";
  return null;
}
