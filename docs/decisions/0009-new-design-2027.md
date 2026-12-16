# 0009: Ny design for publikum, deltakere og arrangør (desember 2026)

- **Status:** Vedtatt
- **Dato:** 2026-12-16
- **Endrer:** [0007](0007-design-identical-to-prototype.md)

## Bakgrunn
Klubben ville at forsiden skulle ligne kåringen på storskjermen, at sidene for publikum og deltakerne skulle ha den
lilla nattebakgrunnen, og at admin og deltakerdelen skulle være enklere å finne fram i. Designet ble avtalt i en
klikkbar prototype, som ligger i `reference/design-2027/index.html` (åpne filen i en nettleser). Den viser hele
kjeden med eksempeldata og en testløype.

## Beslutning
- `reference/prototype.html` er fortsatt fasit for oppførsel, tekster, poengberegningen (`calc`) og kåringen (`next`).
  `reference/design-2027/` er fasit for utseendet der den skiller seg fra prototypen. Koden der er ikke produksjonskode.
- `public/assets/site.css` er fortsatt CSS-en fra prototypen, uendret. Den nye designen ligger i
  `public/assets/design.css`, som lastes etter `site.css` på alle sidene.
- Sidene for publikum og deltakerne har `body.pub`: lilla natt som storskjermen, og fargene i site.css i mørk utgave
  (`color-scheme: dark`). Arrangørsidene (`body.arr`) beholder lys og mørk visning etter innstillingen i nettleseren.
- Forsiden (`/`) lages av Workeren fra innstillingene (`src/pages/home.js`): fasen konkurransen er i, kategoriene,
  premiene, hvem som kan delta og sponsorene.
- Premiene skrives med sponsoren i parentes, og flere premier for samme plass skilles med «+». Sponsorene står i en
  egen innstilling og vises på forsiden.

## Medlemslisten
Den som sender inn, må være medlem av HPGT i Min idrett. Idrettsforbundets medlems-API er bare for godkjente
leverandører, så arrangøren laster opp en eksport av aktive medlemmer fra KlubbAdmin (Excel eller CSV) under
Admin → Medlemsliste ved starten av sesongen. Nettleseren leser filen og sender bare e-postadressene og
innmeldingsdatoene (tabellen `members`, ingen navn). Når en opplasting er ferdig, og e-posten er i listen, godkjennes
bidraget automatisk og loggføres med «medlemslisten» som den som godkjente. Innstillingen `minMemberMonths` krever at
medlemmet var meldt inn et antall måneder før fristen. De andre bidragene venter med et merke under Bidrag, og
arrangøren sjekker medlemskapet i Min idrett. Listen slettes sammen med de andre personopplysningene.

## Etter kåringen og i testmiljøet
- Når en kategori er kåret, ser deltakeren plassen, poengene og juryens begrunnelser for sine egne bidrag under Mine
  bidrag. Før det er resultatet hemmelig.
- I testmiljøet (`ENVIRONMENT=staging`) har hver side en testløype nederst til høyre med stegene i hele kjeden, fra
  innsending til publisering. Den finnes ikke i drift.

## Visuell sammenligning
`npm run test:visual` sammenligner fortsatt hver visning med prototypen. For sidene med `body.pub` får prototypen
samme stilark og klasse før skjermbildet (`pub: true` i `test/visual/compare.mjs`), så elementene og klassene
sammenlignes som før. Forsiden er ny og sammenlignes ikke med prototypen. Den kontrolleres med axe og ende-til-ende-
testene.

## Konsekvenser
- En endring i utseendet gjøres i `design.css`, og i `reference/design-2027/` når den er ny.
- Endringer i oppførsel og poeng gjøres fortsatt i `reference/prototype.html` først.
