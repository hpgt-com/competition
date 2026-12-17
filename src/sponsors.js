// Sponsorene (beslutning 0009): navnene hentes fra premiene (sponsoren i parentes bak premien, eller «… fra X»), og
// arrangøren kan legge til sponsorer uten premie. Hver sponsor kan ha logo (i R2), lenke og hvit bakgrunn bak logoen.
// Vises med logo på storskjermen i «Takk til juryen og sponsorene» etter at vinneren i siste kategori er kåret, under
// jurygruppene, som også kan ha logo (juryInfo). Uten avhengigheter.
import { CATEGORIES } from "./settings.js";

export const MAX_SPONSORS = 40;
export const LOGO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const LOGO_MAX_BYTES = 1_000_000;

const PLACE = ["1. plass", "2. plass", "3. plass"];

// Sponsorene i én premie: «Gavekort (Sponsor A) + Klubbjakke (HPGT)» gir Sponsor A og HPGT
export function prizeSponsors(prize) {
  return String(prize ?? "").split("+").map((p) => p.trim()).map((p) => p.match(/\(([^()]+)\)\s*$/)?.[1] ?? p.match(/\bfra\s+([^()]+)$/i)?.[1] ?? "")
    .map((n) => n.trim()).filter(Boolean);
}

// Alle sponsorene i rekkefølgen de står i premiene, så de uten premie: { name, gave, url, logo, white, extra }
export function sponsorList(s) {
  const map = new Map();
  for (const c of CATEGORIES) {
    (s.prizes?.[c.id] ?? []).forEach((prize, i) => {
      for (const part of String(prize ?? "").split("+").map((p) => p.trim()).filter(Boolean)) {
        for (const name of prizeSponsors(part)) {
          if (!map.has(name)) map.set(name, []);
          map.get(name).push(`${part.replace(/\s*\(([^()]+)\)\s*$/, "").replace(/\s+fra\s+[^()]+$/i, "")} · ${c.name} ${PLACE[i]}`);
        }
      }
    });
  }
  for (const name of s.extraSponsors ?? []) if (!map.has(name)) map.set(name, []);
  return [...map].slice(0, MAX_SPONSORS).map(([name, gave]) => {
    const info = s.sponsorInfo?.[name] ?? {};
    return { name, gave, url: info.url ?? "", logo: info.logo ?? "", white: !!info.white, extra: !gave.length };
  });
}

// Kontroll av sponsorfeltene i innstillingene
export function sponsorErrors(s) {
  const errors = [];
  if (!Array.isArray(s.extraSponsors) || s.extraSponsors.length > MAX_SPONSORS || s.extraSponsors.some((n) => typeof n !== "string" || !n.trim() || n.length > 80)) {
    errors.push(`Sponsorene uten premie må være navn på maks 80 tegn, og høyst ${MAX_SPONSORS}`);
  }
  const info = s.sponsorInfo;
  if (!info || typeof info !== "object" || Array.isArray(info) || Object.keys(info).length > MAX_SPONSORS * 2) errors.push("Sponsoropplysningene er ugyldige");
  else {
    for (const [name, v] of Object.entries(info)) {
      if (name.length > 80 || !v || typeof v !== "object") { errors.push("Sponsoropplysningene er ugyldige"); break; }
      if (v.url && (typeof v.url !== "string" || v.url.length > 200 || !/^https:\/\/[^\s"<>]+$/.test(v.url))) errors.push(`Lenken til ${name} må begynne med https://`);
      if (v.logo && (typeof v.logo !== "string" || !LOGO_ID.test(v.logo))) errors.push(`Logoen til ${name} er ugyldig`);
      if (v.white !== undefined && typeof v.white !== "boolean") errors.push(`Hvit bakgrunn for ${name} er ugyldig`);
    }
  }
  const jury = s.juryInfo;
  if (!jury || typeof jury !== "object" || Array.isArray(jury) || Object.keys(jury).length > MAX_SPONSORS) errors.push("Jurylogoene er ugyldige");
  else {
    for (const [id, v] of Object.entries(jury)) {
      if (id.length > 64 || !v || typeof v !== "object") { errors.push("Jurylogoene er ugyldige"); break; }
      if (v.logo && (typeof v.logo !== "string" || !LOGO_ID.test(v.logo))) errors.push("En jurylogo er ugyldig");
      if (v.white !== undefined && typeof v.white !== "boolean") errors.push("Hvit bakgrunn for juryen er ugyldig");
    }
  }
  return errors;
}

// Jurygruppene på takkeskjermen, i rekkefølgen de ble lagt til: { name, logo, white }
export function juryList(groups, s) {
  return groups.map((g) => ({ name: g.name, logo: s.juryInfo?.[g.id]?.logo ?? "", white: !!s.juryInfo?.[g.id]?.white }));
}

// Filtypen ut fra de første bytene, så bare ekte PNG, JPEG og WebP godtas (ikke SVG, som kan inneholde skript)
export function logoType(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}
