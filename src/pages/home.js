// Forsiden (/): samme uttrykk som kåringen, med fasen konkurransen er i, kategoriene, premiene og hvem som kan delta.
// Designet er forsiden i reference/design-2027/ (beslutning 0009). Lages på serveren fra innstillingene.
import { html } from "./html.js";
import { CATEGORIES, formatDate, categoryFormat } from "../settings.js";
import { osloToUtc, osloEndOfDay } from "../time.js";
import { weights } from "../scoring.js";

// Fasen forsiden viser: 0 innsending, 1 jury og internettstemming, 2 kåringsdagen, 3 etter kåringen
export function homePhase(s, now) {
  if (now <= osloToUtc(s.deadline)) return 0;
  if (now < osloToUtc(`${s.eventDate}T00:00`)) return 1;
  if (now <= osloEndOfDay(s.eventDate)) return 2;
  return 3;
}

const ICONS = {
  foto: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
  film: html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg>`,
  reels: html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="m11 10 3 2-3 2z"/></svg>`,
};

const SCENE = html`<svg viewBox="0 0 600 300" aria-hidden="true"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1a55"/><stop offset=".6" stop-color="#8a4f86"/><stop offset="1" stop-color="#f2a7a0"/></linearGradient></defs><rect width="600" height="300" fill="url(#sky)"/><path d="M0 30 C150 70 300 10 600 50" stroke="#3fe0c5" stroke-width="6" fill="none" opacity=".35"/><path d="M0 60 C180 100 340 30 600 80" stroke="#3fe0c5" stroke-width="3" fill="none" opacity=".25"/><path d="M0 200 L120 150 L210 185 L320 120 L430 175 L600 140 L600 300 L0 300 Z" fill="#4a2b63"/><path d="M0 240 L140 205 L260 230 L380 200 L520 235 L600 220 L600 300 L0 300 Z" fill="#24143a"/><path d="M360 90 Q420 60 480 90" stroke="#ff8a6e" stroke-width="12" stroke-linecap="round" fill="none"/><path d="M366 92 L420 140 L474 92" stroke="#f0ebf7" stroke-width="1.5" fill="none" opacity=".8"/></svg>`;

// Premiene for en plass, som admin har skrevet dem. Flere premier skilles med «+», og sponsoren står i parentes.
export const prizeParts = (text) => String(text ?? "").split(/\s+\+\s+/).map((p) => p.trim()).filter(Boolean);
// Sponsorene, skilt med komma. En sponsor kan ha en https-adresse etter navnet, og blir da en lenke til bedriften.
export const sponsorList = (s) =>
  String(s.sponsors ?? "").split(",").map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(.*?)\s*(https:\/\/\S+)$/);
    if (!m) return { name: x, url: "" };
    let url = "";
    try { const u = new URL(m[2]); if (u.protocol === "https:" && !u.username && !u.password) url = u.href; } catch {}
    return { name: m[1].trim() || (url ? new URL(url).hostname : x), url };
  });

export function renderHome(s, now, { loggedIn = false, results = {} } = {}) {
  const p = homePhase(s, now);
  const w = weights(s);
  const hero = [
    { chip: html`<span class="chip teal"><i></i>Innsendingen er åpen</span>`, cta: html`<a class="btn main big" href="/delta">Send inn bidrag</a>`, note: html`Fristen er <b>${formatDate(s.deadline)}</b>. Du logger inn med Google eller en lenke på e-post.` },
    { chip: html`<span class="chip lil"><i></i>Juryen vurderer, og nettstemmingen er åpen</span>`, cta: html`<a class="btn main big" href="/stem-nett">Stem på nett</a>`, note: html`Stem på favorittene dine i hver kategori fra ${formatDate(s.webFrom)} til <b>${formatDate(s.webTo)}</b>.` },
    { chip: html`<span class="chip coral"><i></i>Kåringen er i dag</span>`, cta: html`<a class="btn main big" href="/stem">Stem i salen</a>`, note: html`Er du på ${s.eventName}? Skriv inn koden som står på storskjermen.` },
    { chip: html`<span class="chip teal"><i></i>Vinnerne er kåret</span>`, cta: html`<a class="btn main big" href="https://hpgt.com/">Se vinnerne på hpgt.com</a>`, note: html`Takk til alle som sendte inn, stemte og var med på kåringen.` },
  ][p];
  const phases = [
    ["Innsending", `Til ${formatDate(s.deadline)}`],
    ["Jury og nettstemming", `${formatDate(s.webFrom)} til ${formatDate(s.webTo)}`],
    ["Kåring", `${formatDate(s.eventDate)}, ${s.eventName}`],
    ["Resultater", "På hpgt.com etter kåringen"],
  ];
  const bars = [["Jury", "j", w.jury], ["Salen", "p", w.hall], ["Nett", "w", w.web]].filter(([, , v]) => v > 0);
  const prizeCats = CATEGORIES.filter((c) => (s.prizes?.[c.id] ?? []).some(Boolean));
  const sponsors = sponsorList(s);
  const resultCats = CATEGORIES.filter((c) => results[c.id]?.length);
  return html`<div class="landing" id="v-start">
 <section class="hero"><div class="left">${hero.chip}
  <h1>Foto- og videokonkurransen ${s.year}</h1>
  <p class="lead">For medlemmene i Harstad Hang- og Paragliderklubb. Send inn bilder, filmer og reels fra sesongen. En jury vurderer, alle kan stemme på nett, og vinnerne kåres på ${s.eventName}.</p>
  <div class="ctas">${hero.cta}${loggedIn ? html`<a class="btn big" href="/mine">Mine bidrag</a>` : ""}<a class="btn big" href="/regler">Les reglene</a></div>
  <p class="note">${hero.note}</p></div>
  <div class="scene">${SCENE}
   <div class="weights"><h2>Slik kåres vinnerne</h2>
   ${bars.map(([n, k, v]) => html`<span class="pill ${k}">${n}</span><span class="bar"><span class="${k} v${v}"></span></span><b>${v} %</b>`)}
   </div></div>
 </section>
 <ol class="phases" aria-label="Tidslinje">${phases.map(([n, d], i) => html`<li class="${i === p ? "now" : i < p ? "done" : ""}"${i === p ? html` aria-current="step"` : ""}><span class="n">${i < p ? "✓" : i + 1}</span><span><b>${n}</b><small>${d}</small></span>${i === p ? html`<span class="now-t">NÅ</span>` : ""}</li>`)}</ol>
 <section class="sec" aria-labelledby="hKat"><h2 id="hKat">Tre kategorier</h2><div class="cats3">${CATEGORIES.map((c) => html`<article>${ICONS[c.id]}<h3>${c.name}</h3><p>${categoryFormat(c, s)}. ${c.publishing}.</p><small>Maks ${s.maxPerCat} bidrag</small></article>`)}</div></section>
 <section class="sec" id="slik" aria-labelledby="hSlik"><h2 id="hSlik">Slik sender du inn</h2><div class="how">
  ${[["Logg inn", "Med Google eller en lenke på e-post."], ["Velg kategori og last opp", "Filen sjekkes mens den lastes opp."], ["Følg statusen", "Under Mine bidrag ser du når bidraget er godkjent."]].map(([t, d], i) => html`<div><b>${i + 1}</b><span><b>${t}</b><br><span>${d}</span></span></div>`)}
  ${p === 0 ? html`<a class="btn main big" href="/delta">Kom i gang</a>` : ""}</div></section>
 ${prizeCats.length ? html`<section class="sec" aria-labelledby="hPremier"><h2 id="hPremier">Premier</h2><div class="przl">${prizeCats.map((c) => html`<div><h3>${c.name}</h3><ol>${[0, 1, 2].map((i) => (s.prizes[c.id][i] ? html`<li><b>${i + 1}. plass</b>${prizeParts(s.prizes[c.id][i]).map((x) => html`<span>${x}</span>`)}</li>` : ""))}</ol></div>`)}</div></section>` : ""}
 <section class="sec" aria-labelledby="hHvem"><h2 id="hHvem">Hvem kan delta</h2><ul class="who">
  <li><b>Medlemmer av HPGT</b><span>Du må være medlem i Min idrett${s.minMemberMonths ? `, innmeldt minst ${s.minMemberMonths} måneder før fristen` : ""}, og du må selv ha tatt og redigert bildet eller filmen du sender inn.</span></li>
  <li><b>Styret, arrangørene og sponsorene</b><span>Kan delta som alle andre. Den som arrangerer, godkjenner ikke sine egne bidrag, og poengene kan ikke endres av noen.</span></li>
  <li><b>Juryen kan ikke delta</b><span>Jurymedlemmene vurderer bidragene og kan ikke sende inn selv. Publikum stemmer på nett og i salen.</span></li></ul>
  <p class="hint">Alle detaljene står i <a href="/regler">reglene</a>.</p></section>
 <section class="sec" id="resultater" aria-labelledby="hRes"><h2 id="hRes">Resultater</h2>
  ${resultCats.length ? html`<div class="res">${resultCats.map((c) => html`<section class="card"><h3>${c.name}</h3>${results[c.id].map((r, i) => html`<div class="r"><span class="m m${i + 1}">${i + 1}</span><span class="th">${r.image ? html`<img src="/stem-nett/bilde/${r.id}" alt="" loading="lazy">` : html`<span class="vid">${c.id === "reels" ? "Reel" : "Film"}</span>`}</span><span><b>${r.title}</b><br><span class="hint">${r.by}${s.prizes?.[c.id]?.[i] ? ` · ${prizeParts(s.prizes[c.id][i]).join(", ")}` : ""}</span></span><b class="d">${r.total}</b></div>`)}</section>`)}</div>`
    : html`<p class="hint">Vinnerne kåres på ${s.eventName} ${formatDate(s.eventDate)}, og resultatene vises her og på hpgt.com etterpå.</p>`}</section>
 ${sponsors.length ? html`<section class="sec" aria-labelledby="hSponsor"><h2 id="hSponsor">Sponsorer</h2><div class="sponsors">${sponsors.map((x) => (x.url ? html`<a href="${x.url}" rel="sponsored noopener">${x.name}</a>` : html`<span>${x.name}</span>`))}</div></section>` : ""}
</div>`;
}
