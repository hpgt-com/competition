// Forhåndsvisning av konkurransesiden slik den blir på hpgt.com. Gjør om markdownen fra buildPage (src/publish.js) til
// HTML med de samme klassene som artikkelmalen i hpgt-web (src/design/Article.astro), så stilarket
// public/assets/preview.css gir omtrent samme utseende. Bare det buildPage og Pages CMS skriver: frontmatter,
// overskrifter, tabeller, lister, avsnitt, bilder, lenker og fet skrift. All tekst escapes (src/pages/html.js).
import { escapeHtml, SafeHtml } from "./pages/html.js";

// Overskrifter får id som i Astro (github-slugger), fordi stilene i hpgt-web velger avsnitt på id
export const headingId = (text) => text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s/g, "-");

const unescapeMd = (s) => s.replace(/\\([\\`*_[\]<>|#])/g, "$1");

// Linjer fra frontmatter: bare enkle verdier, som buildPage skriver dem (strenger i JSON-format eller tall)
function frontmatter(lines) {
  const out = {};
  for (const line of lines) {
    const m = /^([A-Za-z_][\w-]*):\s?(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if (v.startsWith('"')) {
      try {
        v = JSON.parse(v);
      } catch {
        /* står som den er */
      }
    } else if (v.startsWith("'") && v.endsWith("'")) v = v.slice(1, -1).replace(/''/g, "'");
    out[m[1]] = v;
  }
  return out;
}

// Tekst i en linje. src gjør om bildeadresser på hpgt.com til adresser appen kan vise.
function inline(text, src) {
  let out = "";
  let i = 0;
  const link = /^\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/;
  const image = /^!\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/;
  const linkedImage = /^\[!\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)/;
  const href = (u) => (/^(https:\/\/|\/)/.test(u) ? u : "#");
  while (i < text.length) {
    const rest = text.slice(i);
    let m;
    if ((m = linkedImage.exec(rest))) {
      out += `<a href="${escapeHtml(src(m[3]))}"><img src="${escapeHtml(src(m[2]))}" alt="${escapeHtml(unescapeMd(m[1]))}" loading="lazy"></a>`;
    } else if ((m = image.exec(rest))) {
      out += `<img src="${escapeHtml(src(m[2]))}" alt="${escapeHtml(unescapeMd(m[1]))}" loading="lazy">`;
    } else if ((m = link.exec(rest))) {
      out += `<a href="${escapeHtml(href(m[2]))}">${inline(m[1], src)}</a>`;
    } else if ((m = /^\*\*((?:\\.|[^*\\])+)\*\*/.exec(rest))) {
      out += `<strong>${inline(m[1], src)}</strong>`;
    } else if ((m = /^\\([\\`*_[\]<>|#])/.exec(rest))) {
      out += escapeHtml(m[1]);
    } else {
      m = [rest[0]];
      out += escapeHtml(rest[0]);
    }
    i += m[0].length;
  }
  return out;
}

// Deler en tabellrad på | som ikke er escapet
const cells = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());

function blocks(markdown, src) {
  const lines = markdown.split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = /^(#{2,4}) (.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const text = unescapeMd(h[2]);
      out.push(`<h${level} id="${escapeHtml(headingId(text))}">${inline(h[2], src)}</h${level}>`);
      i++;
      continue;
    }
    if (line.startsWith("|") && /^\|[\s|:-]+\|$/.test(lines[i + 1] ?? "")) {
      const head = cells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].startsWith("|")) rows.push(cells(lines[i++]));
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th scope="col">${inline(c, src)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, src)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    const list = /^(-|\d+\.) /.exec(line);
    if (list) {
      const ordered = list[1] !== "-";
      const items = [];
      while (i < lines.length && /^(-|\d+\.) /.test(lines[i])) items.push(lines[i++].replace(/^(-|\d+\.) /, ""));
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t, src)}</li>`).join("")}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,4} |\||-|\d+\. )/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    out.push(`<p>${para.map((p) => inline(p, src)).join(" ")}</p>`);
  }
  return out.join("\n");
}

// images: { "/media/competitions/2027/entries/a.jpg": "/admin/bidrag/<id>/fil" }. Bilder som ikke er med, vises med
// adressen de får på hpgt.com, og mangler derfor i forhåndsvisningen.
export function renderPreview(markdown, images = {}) {
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(markdown);
  const fields = fm ? frontmatter(fm[1].split("\n")) : {};
  const body = fm ? markdown.slice(fm[0].length) : markdown;
  const src = (u) => images[u] ?? u;
  const title = fields.title ?? "";
  return new SafeHtml(`<article class="wrap article">
  <div class="article__main">
    <nav class="crumbs" aria-label="Brødsmuler"><span>Hjem</span><span>/</span><span>Klubben</span><span>/</span><span>Konkurranser</span></nav>
    <h1 class="h1">${escapeHtml(title)}</h1>
    ${fields.lead ? `<p class="lead">${escapeHtml(fields.lead)}</p>` : ""}
    ${fields.image ? `<img class="article__img" src="${escapeHtml(src(fields.image))}" alt="">` : ""}
    <div class="prose">
${blocks(body, src)}
    </div>
  </div>
</article>`);
}
