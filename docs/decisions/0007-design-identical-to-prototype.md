# 0007: Designet er det samme som i prototypen

- **Status:** Vedtatt
- **Dato:** 2026-11-29

## Bakgrunn
Appen hadde sitt eget design, med fargene og skriftene fra prototypen. Klubben vil at designet skal være det samme som
i `reference/prototype.html`, og at et avvik må begrunnes.

## Beslutning
- `public/assets/site.css` er CSS-en i `<style>` i prototypen, uendret. Under den står det som bare finnes i appen,
  med en begrunnelse for hver regel: style-attributtene i prototypen (som CSP-en ikke tillater), skriftene i appen,
  lenker som ser ut som knapper, og noen få elementer prototypen ikke har. `public/assets/screen.css` har bare det
  storskjermen trenger i tillegg.
- Hver visning har samme elementer, klasser og ID-er som visningen i prototypen: `<section class="view on" id="v-…">`.
- `npm run test:visual` (`test/visual/compare.mjs`) tar skjermbilder av hver visning i prototypen og i appen med
  eksempeldataene fra prototypen (`scripts/seed-sample.mjs`), i 400 og 1280 px og lyst og mørkt tema, og sammenligner
  dem med pixelmatch. Grensen er 1 % per visning. Jobben `visual` i CI kjører testen og laster opp bildene.
- Arrangørsidene (Admin og Kåring) har menyen fra prototypen: til venstre på PC (`#aSide`) og nederst på mobil
  (`#aNav`, «Mer» som `popover`), med de samme sidene som `#admin-…` i prototypen. Oversikten på `/admin` og Kåring
  sammenlignes piksel for piksel, med menyen i bildet. De andre sidene i Admin har innhold som bare finnes i appen
  (Access, Google, GitHub), og sammenlignes ikke, men har samme meny, overskrift og kort (`.panel`).

## Avvik, og hvorfor
Testen skjuler eller kopierer bare det som står i listene i `test/visual/compare.mjs`, og rapporten skriver dem ut.

- **Fanene øverst i prototypen** er en del av prototypen, for å bytte mellom visningene. Appen har lenkene for publikum
  og bunnteksten med «Meld fra» i stedet. Begge skjules i sammenligningen. På arrangørsidene har appen bare menyen for
  arrangøren, som starter øverst (`body.arr .side{top:0}`), fordi fanene ikke finnes.
- **Brukere og tilgang** forklarer tilgangen i stedet for å ha en brukerliste: administratorene styres i Cloudflare
  Access og jurygruppene under Jury. Tabellen «Hvem kan gjøre hva» har ikke egen kolonne for konferansier, som er
  administrator i appen.
- **Innlogging:** Google eller lenke på e-post, ikke passord (beslutning 0002 og 0006). Juryen logger inn på samme måte,
  ikke med jurylenke og passord (beslutning 0005), og ser bare sin egen gruppe.
- **Tekster bestemt etter prototypen:** personvernerklæringen, «arrangøren» i stedet for «styret», og at siden er
  offentlig. Teksten fra appen kopieres inn i prototypen før skjermbildet, men bare der elementene er de samme.
- **Juryens poeng lagres når feltene endres**, som i prototypen. Uten JavaScript har hvert kort en Lagre-knapp.
- **Kåring:** «Start avsløringen på nytt» er ikke med, fordi den ville åpnet stemmene og poengene igjen etter at de er
  låst (AGENTS.md). Simuleringen av stemmer finnes bare i prototypen. «Klar for visning» viser hva storskjermen har
  lastet ned.
- **Storskjermen** viser filen som er sendt inn, ikke plassholderen med merknaden «Last opp bildet under Bidrag».
- **Én kode for salen hele kvelden**, som i prototypen. Den lages når stemmingen åpnes første gang, eller med «Ny kode
  for salen», og sendes aldri til mobilene.
- **Send inn bidrag** har én del per kategori, som i prototypen, og «Mine bidrag» på samme side (`/mine`). Skjemaet
  vises som en blokk uten mellomrom mellom delene, slik prototypen ser ut: markeringen i prototypen har
  `display:grid;gap:12px`, men `renderPortal()` nullstiller `style.display`. Statusen sier ikke om deltakeren logget inn
  med Google eller e-post, fordi appen ikke lagrer det. Lenken for film må gå til YouTube og for reels til Instagram
  (prototypen godtar alle https-lenker), og «Avbryt» under opplastingen trekker tilbake bidraget som var i gang. Feltet
  for beskrivelse er tatt bort, som i prototypen.
- **Avkrysningsboksene i Kåring** krymper ikke når teksten går over to linjer. I prototypen gjør `*{min-width:0}` at de krymper eller flyter over hverandre.
- **Overskriftene** er de samme elementene som i prototypen, med `aria-level` der prototypen hopper over et nivå, så
  rekkefølgen blir riktig for skjermlesere.

## Konsekvenser
- En endring i designet gjøres i prototypen først og kopieres til `site.css`. Testen viser hva som er forskjellig.
- Eksempeldataene er de samme i prototypen, i ende-til-ende-testene og i testmiljøet (`node scripts/seed-sample.mjs`).
