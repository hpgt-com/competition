// Reglene for året, laget fra innstillingene og jurygruppene. Samme innhold og oppbygging som rulesHTML og visningen
// «Regler» i reference/prototype.html (docPage i html.js).
import { html, docPage } from "./html.js";
import { CATEGORIES, formatDate, formatSize, groupShare, categoryFormat } from "../settings.js";
import { weights } from "../scoring.js";

export function rulesTitle(s) {
  return `Regler for Foto- og videokonkurransen ${s.year}`;
}

// groups: [{ name, share: { foto, film, reels } }]
// Tabellene ligger i en region som kan rulles sidelengs på smale skjermer, og som kan nås med tastaturet.
export function renderRules(s, groups = []) {
  return docPage({
    id: "rg",
    view: "v-regler",
    title: rulesTitle(s),
    lead: "Teksten oppdateres automatisk når kategorier, frister, jury, vekter, formel eller premier endres. Det som står her, er det systemet faktisk gjør.",
    other: ["/personvern", "Personvernerklæring"],
    body: rulesBody(s, groups),
  });
}

function rulesBody(s, groups) {
  const w = weights(s);
  const xj = w.m.j;
  const xp = w.m.p;
  const xn = w.m.w;
  const hasWeb = w.web > 0;
  const prizeCats = CATEGORIES.filter((k) => (s.prizes[k.id] || []).some(Boolean));

  return html`
    <h2>${rulesTitle(s)}</h2>
    <p>Harstad Hang- og Paragliderklubb arrangerer Foto- og videokonkurransen ${s.year}. Vinnerne kåres på
      ${s.eventName} ${formatDate(s.eventDate)}.</p>

    <h3 aria-level="2">Kategorier</h3>
    <div class="scroll" tabindex="0" role="region" aria-label="Kategorier"><table>
      <thead><tr><th scope="col">Kategori</th><th scope="col">Format</th><th scope="col">Publisering</th><th scope="col">Merk</th></tr></thead>
      <tbody>${CATEGORIES.map(
        (k) => html`<tr><td>${k.name}</td><td>${categoryFormat(k, s)}</td><td>${k.publishing}</td><td>${k.id === "foto" ? `Tema: «${s.photoTheme}»` : k.note}</td></tr>`,
      )}</tbody>
    </table></div>

    <h3 aria-level="2">Hvem kan delta</h3>
    <ul>
      <li>Du må være medlem av HPGT i Min idrett, og du må selv ha tatt og redigert bildet eller filmen du sender inn.</li>
      <li>Styret, arrangørene og sponsorene kan delta. Juryen kan ikke delta.</li>
      <li>Materialet må være tatt mellom ${formatDate(s.periodFrom)} og ${formatDate(s.periodTo)}.</li>
      <li>Hver deltaker kan sende inn ${s.maxPerCat} bidrag per kategori. Samme opptak kan ikke sendes inn i flere kategorier.</li>
    </ul>

    <h3 aria-level="2">Innsending</h3>
    <p>Bidrag sendes inn på påmeldingssiden innen ${formatDate(s.deadline)}. Originalfilen lastes alltid opp, for film og
      reels i tillegg til lenken, slik at bidraget kan vises i best mulig kvalitet på kåringen. Videofiler kan være opptil
      ${formatSize(s.maxVideoMB)} og bilder opptil ${formatSize(s.maxImageMB)}. Styret sjekker at du er medlem i klubbens
      medlemsregister (KlubbAdmin i Min idrett) og godkjenner bidraget før det går videre til juryen. Har klubben lastet opp
      medlemslisten i appen, godkjennes bidrag fra e-postadresser i listen automatisk.</p>

    <h3 aria-level="2">Krav til innholdet</h3>
    <ul>
      <li>Bidraget må være eget materiale.</li>
      <li>Vanlige verktøy med AI-støtte er lov, som støyfjerning, stabilisering, automatisk utsnitt, maskering,
        fargekorrigering og teksting.</li>
      <li>Generert innhold er ikke lov: AI-genererte bilder eller klipp, og generativ fyll som legger til eller fjerner
        vesentlige elementer.</li>
      <li>Juryen eller arrangøren kan be om originalfil eller råklipp. Kan dette ikke leveres, diskvalifiseres bidraget.</li>
      <li>Bidrag som viser brudd på luftromsregler, uforsvarlig flyging eller ulovlig dronebruk, kan avvises.</li>
      <li>Personer som kan gjenkjennes, må ha samtykket til å være med.</li>
      <li>Musikk og lyd må være lov å bruke.</li>
    </ul>

    <h3 aria-level="2">Rettigheter</h3>
    <p>Deltakeren beholder opphavsretten. Klubben får en ikke-eksklusiv rett til å bruke bidragene i egen markedsføring,
      som nettside, sosiale medier, kurs og trykksaker, med navnet til deltakeren oppgitt. Å delta betyr at bidraget og
      navnet ditt vises på kåringen og publiseres med resultatene på hpgt.com og i klubbens sosiale medier.</p>

    <h3 aria-level="2">Jury</h3>
    ${groups.length
      ? html`<p>Bidragene vurderes av ${groups.length > 1 ? "disse jurygruppene" : "jurygruppen"}, uavhengig av hverandre:</p>
        <div class="scroll" tabindex="0" role="region" aria-label="Jurygrupper"><table>
          <thead><tr><th scope="col">Jurygruppe</th>${CATEGORIES.map((k) => html`<th scope="col" class="n">${k.name}</th>`)}</tr></thead>
          <tbody>${groups.map(
            (g) => html`<tr><td>${g.name}</td>${CATEGORIES.map((k) => html`<td class="n">${groupShare(groups, g, k.id)} %</td>`)}</tr>`,
          )}</tbody>
        </table></div>
        <p>Prosentene viser hvor mye hver gruppe teller av juryens poeng i hver kategori.</p>`
      : html`<p>Juryen er ikke satt opp ennå.</p>`}
    <p>Juryen gir 1–10 poeng på fire kriterier per bidrag (maks 40) og skriver en kort begrunnelse som vises på kåringen.</p>
    <ul>${CATEGORIES.map((k) => html`<li><b>${k.name}:</b> ${k.criteria.join(", ")}</li>`)}</ul>
    <p>Et jurymedlem som kjenner en deltaker, melder seg inhabil for det bidraget. Da teller de andre jurygruppene for det
      bidraget.</p>

    <h3 aria-level="2">Publikum</h3>
    <ul>
      <li><b>Salen:</b> de som er til stede på kåringen, stemmer med mobilen. Stemmesiden krever koden som vises på
        storskjermen. Én stemme per kategori, som kan endres til stemmingen stenger.</li>
      ${hasWeb
        ? html`<li><b>Internett:</b> åpent for alle fra ${formatDate(s.webFrom)} til ${formatDate(s.webTo)}, mens
          juryene vurderer. Krever innlogging med e-post, én stemme per kategori som kan endres til stemmingen stenger, og
          du kan ikke stemme på dine egne bidrag. Resultatet holdes hemmelig til kåringen.</li>`
        : ""}
    </ul>

    <h3 aria-level="2">Poengberegning</h3>
    <ol>
      ${s.mode === "prop"
        ? html`<li>Hver gruppe får 12 × eget resultat ÷ beste resultat i gruppen.</li>`
        : html`<li>Salen${hasWeb ? " og internett" : ""} rangeres etter antall stemmer. Plass 1 til 10 gir 12, 10, 8, 7, 6,
          5, 4, 3, 2 og 1 plasspoeng. Likt antall stemmer deler plasspoengene.</li>`}
      ${s.mode === "hybrid"
        ? html`<li>Juryen: hver jurygruppes summer regnes om slik at beste bidrag får 12 og svakeste 0, og resten etter hvor
          nær de ligger. Gruppene vektes som i tabellen over.</li>`
        : s.mode === "rank"
          ? html`<li>Juryen rangerer etter sum av kriteriene og gir plasspoeng på samme måte.</li>`
          : ""}
      <li>Poengene ganges med vekten: jury ×${xj}, salen ×${xp}${hasWeb ? `, internett ×${xn}` : ""}. Maks er
        ${12 * xj} + ${12 * xp}${hasWeb ? ` + ${12 * xn}` : ""} = ${12 * (xj + xp + xn)}.</li>
      <li>Alle poeng rundes av til hele tall og legges rett sammen. Ved likt resultat vinner bidraget med høyest jurysum.</li>
      <li>Leverer ikke en jurygruppe, teller de andre gruppene.</li>
    </ol>

    <h3 aria-level="2">Kontroll</h3>
    <ul>
      <li>Juryens poeng låses når gruppen leverer, og senest ${formatDate(s.webTo)}.</li>
      <li>Ingen, heller ikke arrangøren, kan endre poeng eller stemmer under kåringen. Alle endringer logges.</li>
      <li>Hvis stemmingen på mobil svikter, kan stemmene telles med håndsopprekning og legges inn for hånd. Det logges.</li>
    </ul>

    <h3 aria-level="2">Premier</h3>
    ${prizeCats.length
      ? html`<div class="scroll" tabindex="0" role="region" aria-label="Premier"><table>
          <thead><tr><th scope="col">Kategori</th><th scope="col">1. plass</th><th scope="col">2. plass</th><th scope="col">3. plass</th></tr></thead>
          <tbody>${prizeCats.map((k) => html`<tr><td>${k.name}</td>${[0, 1, 2].map((i) => html`<td>${s.prizes[k.id][i] || ""}</td>`)}</tr>`)}</tbody>
        </table></div>`
      : html`<p>Premiene blir kunngjort senere.</p>`}
    ${prizeCats.length ? html`<p>Sponsoren står i parentes bak premien.</p>` : ""}

    <h3 aria-level="2">Personvern</h3>
    <p>Navn og e-post brukes bare til å gjennomføre konkurransen. E-postadresser og stemmelogg slettes
      ${s.deleteAfterDays} dager etter kåringen. Les hele <a href="/personvern">personvernerklæringen</a>.</p>
    ${s.contact ? html`<p>Spørsmål: ${s.contact}</p>` : ""}
  `;
}
