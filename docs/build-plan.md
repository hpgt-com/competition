# Plan for byggingen

Fra prototypen (`reference/prototype.html`) til konkurranse.hpgt.com. Hver fase leveres som én eller flere pull
requests med tester, og ingenting er ferdig før det er testet mot det som publiseres.

## Viktige datoer

| Dato | Hva |
|---|---|
| Januar 2027 | Utlysningen og reglene ute på hpgt.com (kan publiseres før appen er klar) |
| 1. januar–15. oktober 2027 | Perioden materialet må være tatt i |
| Senest august 2027 | Innsending åpen |
| 15. oktober 2027 kl. 18:00 | Frist for innsending |
| 22. oktober–20. november 2027 | Juryene vurderer og internettstemmingen er åpen, samtidig. Begge er ferdige 20. november kl. 23:59 |
| Uka før 27. november 2027 | Generalprøve og lasttest mot testmiljøet |
| 27. november 2027 | Kåring på julebordet |

## Må gjøres av en eier (før fase 1)

- [ ] Opprett `hpgt-com/competition` fra organisasjonens mal, med regelsett og påkrevde sjekker.
- [ ] Miljøene `staging` og `production` i GitHub, med `production` bare for `main`.
- [ ] Cloudflare-tokens laget for hånd med minst mulig tilgang og utløpsdato: ett for å publisere Workeren og ett for
      å lese planen i OpenTofu.
- [ ] I `hpgt-com/operations` (`infra/hpgt.com`): DNS og videresending for stem.hpgt.com, brannmurreglene, og DNS for
      e-post fra konkurranse.hpgt.com (SPF, DKIM og DMARC).
- [ ] Eget domene på Workeren (konkurranse.hpgt.com og testadressen) i dashbordet, beskrevet i `docs/operations.md`.
- [ ] Turnstile-widget for konkurranse.hpgt.com med forhåndsklarering. Sjekk at planen støtter det.
- [ ] Access med programmer for admin, storskjerm og kontroll, og minst to administratorer.
- [ ] Senere: GitHub-appen «HPGT Kåring» med tilgang bare til hpgt-web (fase 5), og Meta-appen (fase 7).

## Faser

### 1. Grunnmur
Worker med statiske sider og hoder etter web-security.md, D1 med migreringer, CI (bygg, enhetstester, Playwright med
axe, CodeQL), publisering til testmiljøet og driftsdokumentasjonen.
**Ferdig når:** en tom side med alle hoder publiseres til testmiljøet fra `main`, og alle sjekkene er påkrevd.

### 2. Poengberegning og innstillinger
`calc` fra prototypen som egen modul: plasspoeng 12–1, deling ved likt, jury normalisert per gruppe og vektet per
kategori i prosent, salen og internett ganget med vektene, hele tall, rekkefølge for avsløringen. Innstillingene og
reglene som lages fra dem (`rulesHTML`), og personvernerklæringen (`privacyHTML`).
**Ferdig når:** enhetstestene dekker alle reglene, også at én jurygruppe alene gir samme resultat som i prototypen.

### 3. Innsending
Innloggingslenke på e-post, skjema med én avkrysning (regler og personvern), sjekk av filen i nettleseren (størrelse,
lengde, format, oppløsning), opplasting i deler rett til R2 med fremdrift, pause og nye forsøk, «Mine bidrag»,
godkjenning og avvisning med begrunnelse i admin, frist og maks antall per kategori.
**Ferdig når:** en video på 2 GB kan lastes opp fra mobil med brudd underveis, og admin kan godkjenne den.

### 4. Jury og internettstemming
De to går samtidig i perioden etter fristen og stenger samme tidspunkt (innstillingene `webFrom` og `webTo`), så alt
er klart en uke før kåringen.

**Internettstemming:** innlogging med e-postlenke, Turnstile, én stemme per kategori som kan endres til stemmingen
stenger, ingen stemmer på egne bidrag, lenke til YouTube og Instagram ved hvert bidrag, og ingen resultater før
kåringen. Stemmene lagres i D1, ikke i `VoteRoom`, fordi de kommer jevnt over flere uker. Se fanen «Stem (nett)» i
prototypen.

**Jury:** tilgang per jurygruppe, poeng 1–10 på fire kriterier, begrunnelse, inhabilitet, levering som låser poengene, lenke til
YouTube og Instagram som hovedvalg og originalfilen ved siden av, tilbakestilling av tilgang selv.
**Ferdig når:** to jurygrupper kan levere hver for seg, poengene kan ikke endres etterpå, og både juryens poeng og internettstemmene låses automatisk når perioden stenger.

### 5. Kåringen
Storskjerm, kontroll og fjernkontroll (mobil, mus, tastatur og klikker), `VoteRoom` fra spiken med kode per kategori,
nedtelling, tilkoblede mobiler, avsløring gruppe for gruppe og deretter internett og salen én og én fra lavest til
høyest, podium med effekter, pause og angre, «Klar for visning» med filene lastet ned på forhånd, stemmer for hånd som
reserve.
**Ferdig når:** generalprøve med ekte mobiler går gjennom alle tre kategoriene uten feil.

### 6. Publisering og år
Publisering til hpgt-web med pull request (se [0003](decisions/0003-publish-via-pull-request.md)), sikkerhetskopi
(`konkurranse-ÅR-dato`), gjenoppretting, sletting av personopplysninger etter fristen i innstillingene, og nullstilling
til neste år.
**Ferdig når:** en pull request med siden og bildene bygger grønt i hpgt-web.

### 7. Senere
Instagram og YouTube via API (samarbeidsinnlegg, visninger, musikk),
Instagram-kort og felt for vinneren i Reels i hpgt-web.

## Åpne spørsmål

| Spørsmål | Når det må avgjøres |
|---|---|
| Juryen: lenke og passord, eller Access med engangskode? Det som er enklest for juryen avgjør. | Før fase 4 |

## Avgjort

- **Internettstemmingen** er med, i perioden etter fristen mens juryene vurderer, og stenger samtidig med juryene.
- **Workers Paid** tas først hvis døgngrensen på gratisplanen faktisk nås. Rutinen for det står i
  `docs/operations.md`: oppgrader i dashbordet, publiser på nytt om nødvendig, og bruk stemmer for hånd i salen mens
  det pågår.

## Funksjoner i prototypen som skal med

Se `reference/prototype.html` for tekster og oppførsel. Fanene: Stem (mobil), Storskjerm, Bidrag, Jury, Kåring,
Fjernkontroll, Deltaker, Regler, Personvern og Admin. Admin har blant annet testdata, sikkerhetskopi og
gjenoppretting, vekter per kategori, jurygrupper med e-post og invitasjon, premier, innstillinger, sletting av
personopplysninger, godkjenning av bidrag, publisering og logg.
