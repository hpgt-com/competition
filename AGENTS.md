# AGENTS.md

Instruksjoner for kodeagenter og andre som jobber i repoet. Beskrivelsen av prosjektet står i [README.md](README.md).

## Prosjektet

Konkurranseappen konkurranse.hpgt.com for foto- og videokonkurransen til Harstad Hang- og Paragliderklubb: innsending,
jury, stemming i salen, kåring på storskjerm og publisering av resultatene på hpgt.com. Kjører som en Cloudflare
Worker med Durable Objects, D1 og R2. Arkitekturen står i [docs/architecture.md](docs/architecture.md), og planen for
byggingen i [docs/build-plan.md](docs/build-plan.md).

`reference/` inneholder prototypen (`prototype.html`), den klikkbare prototypen for den nye designen (`design-2027/`) og spiken for stemmingen (`spike/`). De viser funksjonene,
tekstene, poengberegningen og beskyttelsene som er avtalt, men koden er ikke produksjonskode: prototypen bruker blant
annet `innerHTML` og innebygd skript. Bygg på nytt etter retningslinjene, og bruk `reference/` som fasit for oppførsel.

## Kommandoer

| Kommando | Når |
|---|---|
| `npm ci` | Etter kloning og etter endringer i låsefilen |
| `npm run dev` | Lokal utvikling (`wrangler dev`) |
| `npm run check` | Før hver pull request: bygget for begge miljøene, enhetstestene, ende-til-ende og den visuelle sammenligningen i én kommando, med oppsummering (`-- --quick`: bare bygg og enhetstester) |
| `npm run build` | Statisk kontroll og bygg-kontroller |
| `npm test` | Etter endringer i koden: enhetstester |
| `npm run test:e2e` | Etter bygget: Playwright med samme hoder som i drift, med axe, og hele innsendingen |
| `npm run test:load` | Før kåringen og etter endringer i stemmingen: lasttestene for salen, etter spiken |
| `npm run test:visual` | Etter endringer i sidene: skjermbilder av hver visning i appen og i `reference/prototype.html` med eksempeldataene, sammenlignet med pixelmatch (grense 1 %). Bildene og rapporten i `test/visual/out/` |
| `node test/load/staging.mjs --kode …` | Generalprøven: simulerte mobiler stemmer mot testmiljøet med et midlertidig `LOAD_TEST_TOKEN` (se fila) |
| `node scripts/seed-sample.mjs --local` | Fyller den lokale databasen med eksempeldataene fra prototypen (`--staging --yes` for testmiljøet) |

`npm run test:e2e` bruker `CHROMIUM_PATH` hvis den er satt. Oppdater tabellen når kommandoene endres.

## Levering

Slik går en endring fra gren til testmiljøet, uten at noen må følge med på hvert steg:

1. `npm run check` er grønn lokalt.
2. Pull request med beskrivelse av endringen og hvordan den er kontrollert. Avvik fra prototypen begrunnes (se Regler).
3. Slå på automatisk merge (`gh pr merge --auto --squash`). Regelsettet på `main` merger når de påkrevde sjekkene er
   grønne, og `main` publiseres bare til testmiljøet. Driftsmiljøet publiseres for hånd (`docs/operations.md`).
4. Feiler en sjekk med `FETCH_ERROR` fra npm-registeret, er det en forbigående feil hos npm: kjør jobben på nytt
   (`gh run rerun <id> --failed`). Andre feil rettes i grenen.
5. Etter merge: se at «Publiser» gikk gjennom (den sjekker `/api/health` og CSP-en i testmiljøet). Endringer som vises
   på storskjermen, i Kåring eller for deltakerne, prøves i testmiljøet før kåringen.

## Regler

- Følg de felles retningslinjene i https://github.com/hpgt-com/guidelines, og reglene for dette repoet i
  [docs/guidelines/](docs/guidelines/README.md) hvis de finnes.
- Alle endringer går via pull request med grønne sjekker. Ikke push til `main`.
- Oppdater dokumentasjonen i samme pull request som endringen.
- Ingen hemmeligheter, tokens eller private opplysninger i repoet.
- Poengberegningen er kjernen i konkurransen. Den ligger i én modul uten avhengigheter, med enhetstester for alle
  regler i `reference/prototype.html` (`calc`), også likhet, inhabilitet, manglende jurygrupper og avrunding.
- Ingen kan endre poeng eller stemmer etter at de er låst, heller ikke admin. Alle endringer logges. Unntaket er
  «Nullstill kåringen» i testmiljøet (`ENVIRONMENT=staging`), for generalprøven. Den finnes ikke i drift.
- Logger og lagrede data inneholder ikke IP-adresser. Grenser per IP holdes bare i minnet.
- Tekster brukerne ser, er på norsk (bokmål). Kode, mapper, felt og ressurser er på engelsk.
- Designet er `reference/prototype.html` (beslutning 0007): `public/assets/site.css` er CSS-en derfra, uendret, og hver
  visning har samme elementer og klasser. Avvik begrunnes i pull requesten og i `test/visual/compare.mjs`, og
  `npm run test:visual` skal være under 1 % per visning.
- Den nye designen fra desember 2026 (beslutning 0009) ligger i `public/assets/design.css` og `reference/design-2027/`:
  lilla bakgrunn på sidene for publikum og deltakerne (`body.pub`) og forsiden. `site.css` er fortsatt uendret.
- Sikkerhetshodene står bare i `src/headers.js`. Bygget skriver `dist/_headers` derfra, og Workeren bruker samme fil.
- Workeren kjører bare for stiene i `run_worker_first` i `wrangler.jsonc`. Statiske filer går utenom den og teller ikke mot
  døgnkvoten.
- Poengberegningen er `src/scoring.js`. `test/scoring.test.js` sammenligner den med `calc` i prototypen, og den testen
  skal alltid gå grønt.
- HTML som lages på serveren, bygges med malfunksjonen `html` i `src/pages/html.js`, som escaper alle verdier.
- `E2E_TEST_MODE` settes bare av `test/e2e/server.mjs` med `--var`, aldri i `wrangler.jsonc`. Bygget stopper hvis den står der.
- Kåringen (`src/show.js`) sammenlignes med `next()` og `calc()` i prototypen steg for steg i `test/show.test.js`.
