// Konkurransesiden på hpgt.com (src/content/pages/konkurranser/ÅR.md i hpgt-web), laget fra resultatene. Appen eier
// avsnittene i OWNED_SECTIONS og feltene i OWNED_FIELDS. Alt annet i en side som finnes fra før (innledning, Sponsorer,
// felt fra Pages CMS), blir stående (beslutning 0003). Ren logikk uten avhengigheter, testet i test/publish.test.js.
import { formatDate, CATEGORIES } from "./settings.js";

export const OWNED_SECTIONS = ["Vinnere", "Poeng", "Juryen", "Innsendte bilder", "Videoer", "Regler"];
export const OWNED_FIELDS = ["title", "lead", "image", "year", "winnerPhoto", "winnerVideo", "updated"];

export const pagePath = (year) => `src/content/pages/konkurranser/${year}.md`;
export const mediaDir = (year) => `public/media/competitions/${year}/entries`;

// Filnavn for et bilde: bokstaver og tall, bindestrek mellom, med æ, ø og å skrevet om. Unikt i listen.
export function imageName(title, by, taken) {
  const slug = (s) => String(s).toLowerCase().replace(/æ/g, "ae").replace(/ø/g, "o").replace(/å/g, "a")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  const base = [slug(title), slug(by)].filter(Boolean).join("-") || "bidrag";
  let name = `${base}.jpg`;
  for (let i = 2; taken.has(name); i++) name = `${base}-${i}.jpg`;
  taken.add(name);
  return name;
}

const yamlString = (v) => JSON.stringify(String(v));
const mdText = (s) => String(s ?? "").replace(/[\\`*_[\]<>|#]/g, (c) => `\\${c}`).replace(/\s+/g, " ").trim();

// Deler en side i frontmatter (som linjer), tekst før første ##-overskrift, og avsnitt
export function parsePage(markdown) {
  const out = { fields: [], intro: "", sections: [] };
  if (!markdown) return out;
  let body = markdown;
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(markdown);
  if (fm) {
    out.fields = fm[1].split("\n").filter(Boolean).map((line) => {
      const m = /^([A-Za-z_][\w-]*):\s?(.*)$/.exec(line);
      return m ? { key: m[1], line } : { key: null, line };
    });
    body = markdown.slice(fm[0].length);
  }
  const parts = body.split(/^## /m);
  out.intro = parts[0].trim();
  for (const part of parts.slice(1)) {
    const nl = part.indexOf("\n");
    const heading = (nl < 0 ? part : part.slice(0, nl)).trim();
    out.sections.push({ heading, body: nl < 0 ? "" : part.slice(nl + 1).trim() });
  }
  return out;
}

// data: { settings, include: { winners, scores, jury, images, videos, rules }, categories: { foto: { rows } ... },
//   photos: [{ title, by, file }], videos: [{ title, by, url, category }], groups: [{ name, members }], today }
// rows: sluttresultatet per kategori i rekkefølge: { title, by, jury, web, hall, total }
export function buildPage(existing, data) {
  const s = data.settings;
  const old = parsePage(existing);
  const inc = data.include;
  const winner = (cat) => data.categories[cat]?.rows?.[0]?.by ?? "";
  const firstPhoto = data.photos.find((p) => p.title === data.categories.foto?.rows?.[0]?.title) ?? data.photos[0];

  const fields = {
    title: `Foto- og videokonkurransen ${s.year}`,
    lead: `Resultatene fra foto- og videokonkurransen ${s.year}, kåret på ${s.eventName} ${formatDate(s.eventDate)}.`,
    image: inc.images && firstPhoto ? `/media/competitions/${s.year}/entries/${firstPhoto.file}` : null,
    year: s.year,
    winnerPhoto: inc.winners ? winner("foto") : null,
    winnerVideo: inc.winners ? winner("film") : null,
    updated: data.today,
  };
  // Feltene som fantes, beholdes der appen ikke eier dem. lead beholdes hvis den er skrevet i Pages CMS.
  const keep = old.fields.filter((f) => !OWNED_FIELDS.includes(f.key) || (f.key === "lead" && !f.line.includes("Resultatene fra")));
  const keptKeys = new Set(keep.map((f) => f.key));
  const fmLines = [
    ...Object.entries(fields).filter(([k, v]) => v !== null && v !== "" && !keptKeys.has(k)).map(([k, v]) => `${k}: ${typeof v === "number" ? v : yamlString(v)}`),
    ...keep.map((f) => f.line),
  ];

  const sections = {};
  if (inc.winners) {
    const cats = CATEGORIES.filter((c) => data.categories[c.id]?.rows?.length);
    const row = (i) => `| ${i + 1}. | ${cats.map((c) => mdText(data.categories[c.id].rows[i]?.by ?? "")).join(" | ")} |`;
    const lines = [`| Plass | ${cats.map((c) => c.name).join(" | ")} |`, `|---|${cats.map(() => "---").join("|")}|`, row(0), row(1), row(2)];
    const prize = (p) => String(p ?? "").trim();
    const prizes = cats.filter((c) => (s.prizes[c.id] ?? []).some(prize));
    sections.Vinnere = lines.join("\n") + (prizes.length
      ? "\n\n### Premier\n\n" + prizes.map((c) => `**${c.name}**\n\n` + s.prizes[c.id].map((p, i) => prize(p) ? `${i + 1}. **${mdText(data.categories[c.id].rows[i]?.by ?? "")}** – ${mdText(p)}` : null).filter(Boolean).join("\n")).join("\n\n")
      : "");
  }
  if (inc.scores) {
    sections.Poeng = CATEGORIES.filter((c) => data.categories[c.id]?.rows?.length).map((c) => [
      `### ${c.name}`, "",
      "| Plass | Bidrag | Jury | Internett | Salen | Sum |", "|---|---|---|---|---|---|",
      ...data.categories[c.id].rows.map((r, i) => `| ${i + 1}. | ${mdText(r.title)} (${mdText(r.by)}) | ${r.jury} | ${r.web} | ${r.hall} | ${r.total} |`),
    ].join("\n")).join("\n\n");
  }
  if (inc.jury && data.groups.length) {
    sections.Juryen = data.groups.map((g) => `- **${mdText(g.name)}**${g.members.length ? `: ${g.members.map(mdText).join(", ")}` : ""}`).join("\n");
  }
  if (inc.images && data.photos.length) {
    sections["Innsendte bilder"] = data.photos.map((p) => {
      const path = `/media/competitions/${s.year}/entries/${p.file}`;
      return `- [![${mdText(p.title)} av ${mdText(p.by)}](${path})](${path}) ${mdText(p.by)}`;
    }).join("\n");
  }
  if (inc.videos && data.videos.length) {
    sections.Videoer = data.videos.filter((v) => /^https:\/\//.test(v.url)).map((v) => `- [${mdText(v.title)}](${v.url}) ${mdText(v.by)}`).join("\n");
  }
  if (inc.rules) {
    sections.Regler = [
      `1. Bildet eller videoen skal være tatt av et medlem i klubben, eller ha et medlem som motiv.`,
      `2. Materialet skal være tatt mellom ${formatDate(s.periodFrom)} og ${formatDate(s.periodTo)}.`,
      `3. Bidragene skulle leveres senest ${formatDate(s.deadline)}.`,
      `4. Juryen vektet ${s.wJ} %, salen ${100 - s.wJ - s.wN} % og internett ${s.wN} %.`,
    ].join("\n");
  }

  // Avsnittene som fantes, står i samme rekkefølge. Appens avsnitt byttes ut der de står, eller legges til i
  // rekkefølgen i OWNED_SECTIONS. Et avsnitt appen eier, men ikke publiserer nå, blir stående som før.
  const out = [];
  const used = new Set();
  for (const sec of old.sections) {
    if (sections[sec.heading] !== undefined) {
      out.push({ heading: sec.heading, body: sections[sec.heading] });
      used.add(sec.heading);
    } else out.push(sec);
  }
  for (const heading of OWNED_SECTIONS) if (sections[heading] !== undefined && !used.has(heading)) out.push({ heading, body: sections[heading] });

  const intro = old.intro || `Bilder og videoer skulle være fra ${s.year}, ha et medlem som fotograf eller motiv og ha sporten vår i fokus. Fristen var ${formatDate(s.deadline)}.`;
  return `---\n${fmLines.join("\n")}\n---\n${intro}\n\n${out.map((sec) => `## ${sec.heading}\n\n${sec.body}`).join("\n\n")}\n`;
}
