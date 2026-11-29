# 0003: Publisering med pull request til hpgt-web

- **Status:** Foreslått
- **Dato:** 2026-11-28

## Bakgrunn
Konkurransesidene på hpgt.com ligger som `src/content/pages/konkurranser/ÅR.md` i hpgt-web, med bildene under
`public/media/competitions/ÅR/entries/`. CSP-en på hpgt.com tillater bare bilder fra hpgt.com selv, og alle endringer
utenom Pages CMS går via pull request.

## Beslutning
Admin velger hva som skal publiseres (vinnere, begrunnelser, bilder og videoer, poengtabell, juryene, reglene) og ser en
forhåndsvisning av siden slik den blir på hpgt.com. «Send til hpgt.com» henter dagens side fra hpgt-web, bytter bare avsnittene appen eier (Vinnere,
Poeng, Juryen, Innsendte bilder, Videoer, Regler) og feltene øverst den eier, og lager en pull request med siden og
bildene. Bildene hentes fra R2, skaleres til maks 2400 px og får fjernet EXIF og GPS. Ingenting publiseres før en med tilgang til hpgt-web
fletter. Uten GitHub-appen kan admin laste ned samme innhold som en pakke med stiene i repoet.

## Konsekvenser
- Følger strukturen og sjekkene i hpgt-web. Formatet er bekreftet ved å bygge hpgt-web med en generert side.
- Innledning, Sponsorer og andre avsnitt skrevet i Pages CMS blir stående.
- Videoer blir liggende i R2. hpgt-web tillater bare bilder og PDF i `public/media/`.
- Reels får ikke videokort på hpgt.com før hpgt-web får støtte for Instagram (egen sak senere).

## Alternativer som ble vurdert
- Lenke bildene fra R2: blokkeres av CSP-en på hpgt.com.
- Commit rett til `main`: bryter regelen om pull request i hpgt-web.
