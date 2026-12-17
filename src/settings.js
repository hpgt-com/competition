// Innstillingene for året: datoer, grenser, vekter og premier. Standardverdiene er de samme som i prototypen (CFG0 og
// tilstanden i reference/prototype.html). Lagrede verdier ligger som JSON i D1-tabellen `settings` under nøkkelen
// SETTINGS_KEY og legges over standardverdiene. Ukjente nøkler ignoreres.
import { sponsorErrors } from "./sponsors.js";

export const SETTINGS_KEY = "season";

// Kategoriene er faste. Teksten for format, publisering og merknad står i reglene.
export const CATEGORIES = [
  {
    id: "foto",
    name: "Foto",
    format: "Ett bilde",
    publishing: "Lastes opp i full oppløsning",
    note: "Følg årets tema",
    criteria: ["Komposisjon", "Teknisk kvalitet", "Tema", "Uttrykk"],
  },
  {
    id: "film",
    name: "Film",
    format: "Film, 16:9, minst 1080p, 1–3 minutter",
    publishing: "Publiseres på YouTube. Sluttfilen med lyd, slik den publiseres, lastes opp her",
    note: "Lyd og musikk må være lov å bruke",
    criteria: ["Historie", "Klipp og lyd", "Bildekvalitet", "Sporten i fokus"],
  },
  {
    id: "reels",
    name: "Reels",
    format: "Reel, 9:16",
    publishing: "Publiseres på Instagram som samarbeidsinnlegg med @harstadparagliding. Sluttfilen med lyd, slik den publiseres, lastes opp her",
    note: "Lyd og musikk må være lov å bruke",
    criteria: ["Åpning", "Tempo", "Kreativitet", "Bruk av formatet"],
  },
];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

// Lengden på reels er en innstilling (reelsMaxSec), fordi en reel skal vises i salen under kåringen. Minst 15 sekunder.
export const REELS_MIN_SEC = 15;
export const reelsLength = (s) => `${REELS_MIN_SEC}–${s.reelsMaxSec ?? DEFAULT_SETTINGS.reelsMaxSec} sekunder`;
// Formatet slik reglene viser det
export const categoryFormat = (c, s) => (c.id === "reels" ? `${c.format}, ${reelsLength(s)}` : c.format);

export const DEFAULT_SETTINGS = {
  year: 2027,
  photoTheme: "Lys",
  periodFrom: "2027-01-01",
  periodTo: "2027-10-15",
  deadline: "2027-10-15T18:00",
  webFrom: "2027-10-22",
  webTo: "2027-11-20T23:59",
  eventDate: "2027-11-27",
  // Når kåringen skjer, som tekst, så lenge datoen er foreløpig: «november eller desember» gir «i november eller desember
  // 2027» der datoen ellers står for deltakerne. Tom tekst: datoen vises. eventDate brukes fortsatt i beregningene.
  eventText: "november eller desember",
  eventName: "", // brukes ikke lenger: tekstene viser bare datoen for kåringen
  maxPerCat: 1,
  // Hvor mange måneder før fristen innsenderen må ha vært medlem for å bli godkjent automatisk (0: ingen krav)
  minMemberMonths: 0,
  maxVideoMB: 4000,
  maxImageMB: 50,
  // Maks lengde på reels i sekunder (prototypen hadde 90). Vises i reglene, skjemaet og på storskjermen.
  reelsMaxSec: 45,
  deleteAfterDays: 90,
  contact: "",
  mode: "rank",
  wJ: 60,
  wN: 10,
  juryReveal: "group",
  whyFirst: true,
  webAll: false,
  // Topp N i hver runde av avsløringen vises enkeltvis. De andre får poengene samlet først (0: alle enkeltvis).
  topN: 5,
  prizes: { foto: ["", "", ""], film: ["", "", ""], reels: ["", "", ""] },
  // Gammel liste over sponsorer (navn med komma). Brukes ikke lenger: sponsorene står ved premiene og i sponsorInfo.
  sponsors: "",
  // Logo og hvit bakgrunn per jurygruppe (id), for «Takk til juryen og sponsorene» på storskjermen
  juryInfo: {},
  // Sponsorene (src/sponsors.js): logo, lenke og hvit bakgrunn per navn, og sponsorer uten premie
  sponsorInfo: {},
  extraSponsors: [],
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

// Lagrede verdier over standardverdiene. Bare kjente nøkler med riktig type tas med.
export function mergeSettings(stored) {
  const out = structuredClone(DEFAULT_SETTINGS);
  if (!stored || typeof stored !== "object") return out;
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    const v = stored[key];
    if (v === undefined || v === null) continue;
    if (key === "prizes") {
      for (const id of CATEGORY_IDS) {
        const list = v[id];
        if (Array.isArray(list)) out.prizes[id] = [0, 1, 2].map((i) => (typeof list[i] === "string" ? list[i] : ""));
      }
    } else if (Array.isArray(def) || Array.isArray(v)) {
      if (Array.isArray(def) && Array.isArray(v)) out[key] = v;
    } else if (typeof v === typeof def) {
      out[key] = v;
    }
  }
  return out;
}

// Kontroll før lagring. Gir en liste med feil på norsk, tom når innstillingene er gyldige.
export function validateSettings(s) {
  const errors = [];
  const need = (key, re, label) => {
    if (typeof s[key] !== "string" || !re.test(s[key]) || Number.isNaN(Date.parse(s[key]))) errors.push(`${label} er ikke en gyldig dato`);
  };
  need("periodFrom", DATE, "Perioden fra");
  need("periodTo", DATE, "Perioden til");
  need("deadline", DATETIME, "Fristen");
  need("webFrom", DATE, "Internettstemmingen åpner");
  need("webTo", DATETIME, "Internettstemmingen stenger");
  need("eventDate", DATE, "Kåringen");
  if (typeof s.eventText !== "string" || s.eventText.length > 60 || /[<>]/.test(s.eventText)) errors.push("Når kåringen skjer, må være tekst på maks 60 tegn");
  if (errors.length === 0) {
    // Datoene sammenlignes som tekst (YYYY-MM-DD), som gir riktig rekkefølge
    const day = (key) => s[key].slice(0, 10);
    if (!(day("periodFrom") <= day("periodTo"))) errors.push("Perioden må starte før den slutter");
    if (!(day("periodTo") <= day("deadline"))) errors.push("Perioden må slutte senest på fristen");
    if (!(day("deadline") < day("webFrom"))) errors.push("Internettstemmingen må åpne etter fristen");
    if (!(day("webFrom") <= day("webTo"))) errors.push("Internettstemmingen må åpne før den stenger");
    if (!(day("webTo") < day("eventDate"))) errors.push("Internettstemmingen og juryene må være ferdige før kåringen");
  }
  const int = (key, min, max, label) => {
    if (!Number.isInteger(s[key]) || s[key] < min || s[key] > max) errors.push(`${label} må være et helt tall fra ${min} til ${max}`);
  };
  int("year", 2026, 2100, "Året");
  int("maxPerCat", 1, 5, "Maks bidrag per kategori");
  int("minMemberMonths", 0, 24, "Medlem minst antall måneder før fristen");
  int("maxVideoMB", 100, 10_000, "Maks størrelse på video (MB)");
  int("maxImageMB", 5, 200, "Maks størrelse på bilder (MB)");
  int("reelsMaxSec", 20, 90, "Maks lengde på reels (sekunder)");
  int("deleteAfterDays", 1, 365, "Sletting etter antall dager");
  int("wJ", 0, 100, "Vekten for juryen");
  int("wN", 0, 100, "Vekten for internett");
  int("topN", 0, 20, "Antall som vises enkeltvis (topp)");
  if (s.wJ % 10 !== 0 || s.wN % 10 !== 0) errors.push("Vektene må være hele tiere");
  if (s.wJ + s.wN > 100) errors.push("Juryen og internett kan til sammen ikke veie mer enn 100 %");
  if (!["rank", "hybrid", "prop"].includes(s.mode)) errors.push("Ukjent poengmodus");
  if (!["group", "all"].includes(s.juryReveal)) errors.push("Ukjent måte å avsløre juryen på");
  for (const key of ["photoTheme", "eventName", "contact"]) {
    if (typeof s[key] !== "string" || s[key].length > 200) errors.push(`${key} må være tekst på maks 200 tegn`);
  }
  if (typeof s.sponsors !== "string" || s.sponsors.length > 600) errors.push("sponsors må være tekst på maks 600 tegn");
  errors.push(...sponsorErrors(s));
  return errors;
}

// Andelen hver jurygruppe teller i en kategori, i hele prosent av summen for kategorien
export function groupShare(groups, group, categoryId) {
  const total = groups.reduce((a, g) => a + (Number(g.share?.[categoryId]) || 0), 0) || 1;
  return Math.round((100 * (Number(group.share?.[categoryId]) || 0)) / total);
}

const MONTHS = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];

// «15. oktober 2027» eller «15. oktober 2027 kl. 18:00». Tidspunktene er norsk tid og leses som tekst, så resultatet
// ikke avhenger av tidssonen der koden kjører.
export function formatDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value ?? "");
  if (!m) return value ?? "";
  const text = `${Number(m[3])}. ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
  return m[4] ? `${text} kl. ${m[4]}:${m[5]}` : text;
}

// Når kåringen skjer, for deltakerne: «i november eller desember 2027» så lenge eventText er satt, ellers «27. november
// 2027». Med prep: false uten «i».
export function eventWhen(s, { prep = true } = {}) {
  const t = String(s.eventText ?? "").trim();
  if (!t) return formatDate(s.eventDate);
  return `${prep ? "i " : ""}${t} ${s.year}`;
}

// Datoen et antall dager etter en dato (YYYY-MM-DD)
export function addDays(date, days) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatSize(mb) {
  return mb >= 1000 ? `${(mb / 1000).toFixed(1).replace(".", ",")} GB` : `${mb} MB`;
}
