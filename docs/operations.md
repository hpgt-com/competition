# Drift

Publisering, miljøer, nøkler, databasen og fremgangsmåter for konkurranse.hpgt.com. Arkitekturen står i
[architecture.md](architecture.md), og det appen trenger i sonen hpgt.com (stem.hpgt.com, brannmurreglene og DNS for
e-post), i `docs/competition.md` i hpgt-com/operations.

Brannmuren i sonen blokkerer alle stier og metoder som ikke står i regelen «ukjente metoder og stier». En ny rute legges
inn i operations før den legges inn her. `test/firewall.test.js` har en kopi av listen og stopper en rute som ville
blitt blokkert.

## Miljøer

| Miljø | Adresse | Worker | D1 | GitHub-miljø | Publiseres |
|---|---|---|---|---|---|
| Testmiljøet | konkurranse-test.hpgt.com | `competition-staging` | `competition-staging` | `staging` | Ved hver push til `main` |
| Driftsmiljøet | konkurranse.hpgt.com | `competition` | `competition` | `production` (bare `main`) | Actions → «Publiser» → Run workflow → `production` |

Oppsettet står i `wrangler.jsonc`: driftsmiljøet øverst og testmiljøet under `env.staging`. workers.dev og
forhåndsvisningsadressene er av i begge. Testmiljøet har `X-Robots-Tag: noindex` på alle svar.

## Arbeidsflyter

| Fil | Jobber | Hva |
|---|---|---|
| `.github/workflows/ci.yml` | `build`, `e2e`, `visual` | Bygg med kontroller, enhetstester, migreringene på en tom database, `wrangler deploy --dry-run`, ende-til-ende med axe, og sammenligningen med prototypen (grense 1 %). Påkrevd |
| `.github/workflows/security.yml` | `dependency-review`, `workflow-security` | Sårbare avhengigheter og zizmor. Påkrevd |
| `.github/workflows/code-scanning.yml` | `analyze` | CodeQL for JavaScript og arbeidsflytene. Høy alvorlighet stopper merge |
| `.github/workflows/deploy.yml` | `build`, `publish` | Bygger uten nøkler, kjører D1-migreringene og publiserer, og sjekker `/api/health` og CSP-en etterpå |
| `.github/workflows/scorecard.yml` | `analysis` | OpenSSF Scorecard hver mandag |
| `.github/workflows/keepalive.yml` | `keepalive` | Slår de aktive arbeidsflytene på igjen via API-et den 1. hver måned, så GitHub ikke stopper de planlagte kjøringene (CodeQL, Scorecard) etter 60 dager uten aktivitet i repoet. Ingen commits |
| `.github/workflows/dependabot-automerge.yml` | `automerge` | Automatisk merge av patch og minor for npm-pakker og GitHub Actions, med et token fra GitHub-appen «HPGT Automation» |

Byggjobbene installerer med `npm ci --ignore-scripts` og kontrollerer signaturene og attestasjonene til pakkene med
`scripts/audit-signatures.mjs` (`npm audit signatures`). npm-registeret svarer av og til feil i et par minutter
(`FETCH_ERROR`, «OK» i stedet for JSON på attestasjonene). Da prøver skriptet igjen inntil fire ganger, med 15, 30, 60
og 120 sekunders venting. En ugyldig eller manglende signatur stopper med en gang. Går den fortsatt ikke gjennom, kjør
de feilede jobbene på nytt (`gh run rerun <id> --failed`).

`deploy.yml` kjører bare når repovariabelen `DEPLOY_ENABLED` er `true`. Byggjobben pakker Workeren med avhengighetene.
Jobben `publish` installerer bare Wrangler fra `deploy/package-lock.json` og publiserer den ferdige pakken
(`--no-bundle`), så den kjører ingen annen kode fra repoet.

Dependabot-oppdateringer (patch og minor av npm-pakker og Actions, også Wrangler og sikkerhetsoppdateringer) merges
automatisk når alle påkrevde sjekker er grønne, etter kriteriene i github-security.md («Automatisk merge»): bygget med
signaturkontrollen og `wrangler deploy --dry-run`, enhetstestene, ende-til-ende med axe, `dependency-review` og zizmor.
Hovedversjoner merges for hånd. Repoet publiserer ved push til `main`, og en merge med `GITHUB_TOKEN` starter ikke
publiseringen, så automatisk merge slås på med et token fra klubbens felles GitHub-app for automatisering i GitHub
Actions.

### GitHub-appen «HPGT Automation»

Felles app for automatiseringen i GitHub Actions i hpgt-com (også hpgt-web og flying-sites), med bare Contents og Pull
requests (skrive). Den er adskilt fra «HPGT Competition», som Workeren bruker mot hpgt-web og form-submissions og ikke
skal kunne skrive til dette repoet. Oppsettet i dette repoet (en med admin-tilgang til hpgt-com):

1. «Install App» på «HPGT Automation» (hpgt-com → Settings → Developer settings → GitHub Apps) → legg competition til
   blant repoene i installasjonen.
2. På appsiden: «Generate a private key» (laster ned en `.pem`-fil). Hvert repo har sin egen nøkkel, så en nøkkel kan
   trekkes tilbake uten å berøre de andre.
3. Miljøet `automation` (bare `main`) med hemmeligheten `APP_PRIVATE_KEY` (hele innholdet i `.pem`-filen). Slett så
   `.pem`-filen.
4. Variabelen `APP_CLIENT_ID` (Client ID på appsiden). Jobben kjører først når variabelen finnes.
5. Actions-policyen «Dependabot automerge: pull_request_target» i hpgt-com (Settings → Actions → Policies): aktiv for
   alle repoer, bare for `.github/workflows/dependabot-automerge.yml`, med «Restrict events» satt til
   `pull_request_target`. GitHub blokkerer `pull_request_target` i offentlige repoer uten en slik policy, og da feiler
   arbeidsflyten ved oppstart (`startup_failure`) på hver PR. Policyen er felles for alle repoene i organisasjonen.

Miljøet, variabelen og installasjonen står i `github.json` i operations. Policyen i punkt 5 står ikke der ennå.

Neste PR fra Dependabot viser om det virker: jobben `automerge` slår på automatisk merge, og PR-en merges når
sjekkene er grønne. Major-oppdateringer får en merknad om at de merges manuelt.

## Første oppsett

En eier gjør dette én gang. Rekkefølgen står også i `docs/build-plan.md` («Må gjøres av en eier»).

1. **Repoet** lages fra `hpgt-com/repo-template` og legges til i `github.json` i operations med de påkrevde sjekkene
   `build`, `e2e`, `visual`, `dependency-review`, `workflow-security` og CodeQL. Miljøene `staging` og `production` (bare `main`)
   står der også.
2. **D1-databasene** `competition-staging` og `competition` ligger i kontoen HPGT med `jurisdiction: eu`, så
   personopplysningene lagres og behandles i EU. Jurisdiksjonen kan ikke endres etter at databasen er laget. ID-ene står
   i `wrangler.jsonc`. Lages de på nytt:

   ```bash
   npx wrangler d1 create competition-staging --jurisdiction eu
   npx wrangler d1 create competition --jurisdiction eu
   ```

   Publiseringen stopper så lenge ID-ene i `wrangler.jsonc` er nuller.
3. **Cloudflare-tokenene** lages for hånd under Manage Account → Account API Tokens → Create Token → Custom token,
   ett per miljø, så tokenet for testmiljøet ikke kan publisere til drift eller til de andre Workerne i kontoen:

   | Token | Policy for Workers | Policy for D1 | Ligger i miljøet |
   |---|---|---|---|
   | `competition-publish-staging` | Specified Workers → `competition-staging`, *Individual Workers Editor* | Entire Account, *D1 Write* | `staging` |
   | `competition-publish` | Specified Workers → `competition`, *Individual Workers Editor* | Entire Account, *D1 Write* | `production` |

   *Individual Workers Editor* kan publisere den ene Workeren, men ikke lage eller slette Workere. Workerne finnes fra
   før (punkt 5). D1 kan ikke begrenses til én database, så begge tokenene kan skrive til alle D1-databasene i kontoen.
   Utløpsdatoen er 31. januar 2028 og står i `expiry.json` i operations. Tokenene og konto-ID-en legges som secrets:

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN --env staging --repo hpgt-com/competition      # competition-publish-staging
   gh secret set CLOUDFLARE_API_TOKEN --env production --repo hpgt-com/competition   # competition-publish
   gh secret set CLOUDFLARE_ACCOUNT_ID --env staging --repo hpgt-com/competition
   gh secret set CLOUDFLARE_ACCOUNT_ID --env production --repo hpgt-com/competition
   ```

   Tokenet for å lese planen i OpenTofu hører til operations.
4. **Publiseringen** slås på av `DEPLOY_ENABLED=true` i `github.json` i operations (`apply-settings.mjs --apply`).
   Deretter publiseres testmiljøet ved hver push til `main`.
5. **Egne domener:** `konkurranse-test.hpgt.com` er koblet til `competition-staging` og `konkurranse.hpgt.com` til
   `competition` (Workers & Pages → Worker → Settings → Domains & Routes). Cloudflare lager DNS-postene og
   sertifikatene, og de står ikke i `infra/` i operations. Koblingen blir stående når Workeren publiseres på nytt. Mangler
   den, legges den til der som Custom domain. Navnene står i `certificates.json` i operations.
6. **Kontroll:** `curl -sI https://konkurranse-test.hpgt.com/` viser CSP-en, og
   `https://konkurranse-test.hpgt.com/api/health` gir `{"ok":true}`.

## Ressurser i Cloudflare

Laget én gang i kontoen HPGT. Navnene står i `wrangler.jsonc`.

| Ressurs | Testmiljøet | Driftsmiljøet | Merknad |
|---|---|---|---|
| D1 | `competition-staging` | `competition` | `jurisdiction: eu` |
| R2 | `competition-media-staging` | `competition-media` | `jurisdiction: eu`, privat. Lages med `npx wrangler r2 bucket create <navn> --jurisdiction eu` |
| E-post | `konkurranse@hpgt.com` | samme | Resend, region eu-west-1 (se under). DNS-postene står i `infra/` i operations (`docs/competition.md`). `konkurranse@hpgt.com` er konkurransens egen bruker i Google Workspace («HPGT Konkurranse»), så svar kommer fram |
| Turnstile | Widgeten «konkurranse.hpgt.com» | samme | Vertsnavn `hpgt.com` med forhåndsklarering på nivået `managed`. Nøkkelen står i `wrangler.jsonc`, og hemmeligheten ligger som secret `TURNSTILE_SECRET` på begge Workerne |
| Access | Teamet `hpgt.cloudflareaccess.com` | samme | Se under |

### Turnstile-hemmeligheten

Hemmeligheten settes på Workeren, ikke i GitHub. Den blir stående ved hver publisering. Lages widgeten på nytt:

```bash
npx wrangler secret put TURNSTILE_SECRET --env staging
npx wrangler secret put TURNSTILE_SECRET
```

### Access for admin

Access står foran `/admin`, `/skjerm`, `/kontroll`, `/fjernkontroll`, `/ws/skjerm`, `/api/show` og `/api/admin` på begge
adressene. Innloggingsvalgene er «Microsoft Entra ID (HPGT)», «Google» og «Engangskode på e-post», uten automatisk
videresending, så administratoren velger selv. Workeren kontrollerer i tillegg
JWT-en mot teamet `hpgt.cloudflareaccess.com` og AUD-taggen i `ACCESS_AUD` i `wrangler.jsonc`.

| App i Zero Trust | Adresse | AUD i `wrangler.jsonc` |
|---|---|---|
| «Konkurranse: admin» | konkurranse.hpgt.com | Øverst |
| «Konkurranse: admin (test)» | konkurranse-test.hpgt.com | Under `env.staging` |

Access bekrefter bare e-postadressen. Hvem som er administrator, avgjør appen (beslutning 0008):

- **Eierne** står i hemmeligheten `ADMIN_OWNERS` på hver Worker, kommaseparert. De kan ikke fjernes i admin. Planen
  sier minst to, så en eier kan ta over. Mangler hemmeligheten, svarer admin 503.
- **Administratorene** legges til og fjernes av eierne under Admin → Mer → Brukere og tilgang, med tilgang til de delene
  av admin de trenger (for eksempel «Godkjenner», som bare ser Bidrag). De gjelder bare i miljøet de
  legges til i.

```bash
npx wrangler secret put ADMIN_OWNERS --env staging   # f.eks. eier1@example.com,eier2@example.com
npx wrangler secret put ADMIN_OWNERS
```

Rekkefølgen er viktig: sett `ADMIN_OWNERS` først, og bytt policyen i Access etterpå. Hver av appene i tabellen har sin
egen policy «Alle med engangskode» (Allow, Include: Everyone) i stedet for den gjenbrukbare policyen «Administratorer»,
og alle tre innloggingsvalgene gir samme tilgang: Access bekrefter bare e-postadressen. Den felles Access-gruppen «HPGT: administratorer»
brukes ikke lenger av konkurransen, og endres ikke fra appen. Lages appen på nytt, endres AUD-taggen, og den settes i
`wrangler.jsonc` i en pull request.

#### Microsoft i Access

«Microsoft Entra ID (HPGT)» er en egen app-registrering i klubbens katalog `hpgtcom.onmicrosoft.com`, adskilt fra
innloggingen for deltakerne (minste tilgang):

- Navn «Cloudflare Access – HPGT admin», *Single tenant only*, så bare brukere i katalogen kan logge inn. Andre
  administratorer inviteres til katalogen først, ellers bruker de Google eller engangskoden.
- Redirect URI (Web): `https://hpgt.cloudflareaccess.com/cdn-cgi/access/callback`.
- Optional claim `email` på ID-tokenet. Tillatelser i Microsoft Graph (delegert, med admin consent): `openid`, `email`,
  `profile`, `offline_access` og `User.Read`. Ingen gruppetillatelser.
- Hemmeligheten (24 måneder, beskrivelse `hpgt.cloudflareaccess.com`) ligger bare i innloggingsmetoden i Zero Trust
  (Integrations → Identity providers), med PKCE på. Når den går ut, lages en ny i Entra og limes inn der.

«Google» er den samme innloggingsmetoden som Flysteder-redigeringen bruker.

## Teste hele kjeden i testmiljøet

Datoene i innstillingene ligger fram i tid, så i testmiljøet kan appen settes i en **testfase** under Admin →
Innstillinger → «Testmiljøet: testfase». Appen later da som klokka står midt i fasen, regnet fra datoene i
innstillingene, uten at datoene endres:

| Testfase | Hva som virker |
|---|---|
| Ekte dato | Dagens dato, som i drift |
| Innsendingen er åpen | Dagen før fristen: send inn bidrag og godkjenn dem |
| Juryene vurderer, og internettstemmingen er åpen | Midt mellom «Internettstemmingen åpner» og «stenger»: juryene vurderer og leverer, og stem på nett (også på mobil) |
| Kåringen | Kl. 18 på kåringsdatoen: innsending, juryer og internettstemming er stengt, og bildene vises på `/stem` |

Arrangørsidene viser testfasen øverst så lenge den er på, og endringen logges. Stemmingen i salen styres fra Kåring og
avhenger ikke av datoen. Testfasen finnes ikke i drift: der leses den aldri, og skjemaet vises ikke. Rekkefølgen for en
generalprøve: «Innsendingen er åpen» → send inn og godkjenn, «Juryene vurderer» → jury og stem på nett, «Kåringen» →
«Nullstill kåringen», «Klargjør for visning» og kåringen med mobilene i salen, og til slutt «Ekte dato».

## Kontakter for jury og sponsorer

Admin → Kontakter er en oversikt over hvem dere tenker å spørre som jury og sponsor. Oversikten har en hake per steg
(Spurt, Ja, Nei, Logo mottatt, og for sponsorer Premie avtalt og Premie mottatt) som krysses av og fjernes med ett trykk,
og datoen settes når dere krysser av. Alt står i én tabell med statusmerke (Ja, Venter på svar, Ikke spurt, Nei), og
filteret øverst viser én type eller én status. Over filteret står en oppsummering for sponsorene. «Endre» på raden åpner
skjemaet for status, kontaktperson, e-post, hva kontakten bidrar med, notat og sletting. Det kontakten bidrar med
(for eksempel «3 sekker og 3 bøker (264 euro)») vises under navnet, og loggen får hele teksten hver gang den endres.
Listen er sortert med Ja øverst, så Venter på svar og Ikke spurt. Trykk på en kolonneoverskrift for å sortere på den
(datoene med den nyeste først). De som har sagt nei eller ikke svarte, står i en sammenfoldet liste under tabellen,
og filteret «Nei» viser dem i tabellen. På mobil blir hver rad et kort. Kontaktene ligger bare i databasen i hvert miljø, ikke i repoet, og bare
administratorer ser dem. Bruk driftsmiljøet for de ekte kontaktene. Tabellen er ikke med i sikkerhetskopien, og den blir
stående ved nytt år og ved sletting av personopplysninger, fordi den gjelder samarbeidspartnere og ikke deltakere.

## Følge opp juryen

Under Admin → Jury viser hver gruppe når invitasjonen og påminnelsen sist ble sendt, når gruppen sist lagret en
vurdering og sist logget inn, og fremdriften per bidrag (vurdert, mangler eller inhabil). Poeng og begrunnelser vises
ikke for admin før kåringen, fordi en administrator kan delta selv. «Send påminnelse» sender gruppen antallet som
gjenstår og fristen, og finnes til gruppen har levert eller perioden har stengt. Både invitasjonen og påminnelsen står
i loggen.

## Teste innsending mot testmiljøet

Ende-til-ende-testene laster opp en fil i tre deler med et brudd. Ferdig-kriteriet i fase 3 er en video på 2 GB fra mobil
med brudd underveis, og den testes for hånd mot konkurranse-test.hpgt.com: logg inn på mobilen, send inn en stor video,
slå av mobilnettet midt i, slå det på igjen og se at opplastingen fortsetter. Godkjenn bidraget i `/admin/bidrag`, og
last ned filen for å se at den er hel. Send også inn foto, film og reels samtidig, og se at de lastes opp etter hverandre
og står under «Mine bidrag».

## Kåringen

Kåringen styres fra `/kontroll` (PC) eller `/fjernkontroll` (mobil), og vises på `/skjerm`. Alle tre ligger bak Access.
Mobilene i salen stemmer på `/stem` (QR-koden på skjermen). Tilstanden ligger i `VoteRoom`, så en side kan lastes på
nytt når som helst.

| Når | Hva |
|---|---|
| Uka før | Generalprøve og lasttest mot testmiljøet (testfasene under «Teste hele kjeden i testmiljøet» setter datoen uten å endre innstillingene): `npm run test:load` lokalt, og med ekte mobiler mot konkurranse-test.hpgt.com gjennom alle tre kategoriene. «Nullstill kåringen» nederst i Kåring (bare i testmiljøet) starter kåringen på nytt, så generalprøven kan kjøres flere ganger. `test/load/staging.mjs` simulerer salen mot testmiljøet med koden fra storskjermen og et midlertidig secret `LOAD_TEST_TOKEN` på `competition-staging` (forbi Turnstile, bare i testmiljøet), som slettes etterpå |
| Samme dag | Åpne `/skjerm` på PC-en ved storskjermen. Kryss av for kategoriene som er med i kåringen under «Klar for visning» i Kåring (`/kontroll`, alle tre som standard) og trykk «Klargjør for visning». Det klargjør alle kategoriene i kåringen som ikke har startet avsløringen, og storskjermen laster ned filene i alle. Vent til «Klar for visning» viser filene lastet ned. Filene ligger i nettleseren på storskjermen med versjonen (størrelse og endringstid), så en fil som er byttet, hentes på nytt når kategorien klargjøres |
| Per kategori | «Åpne stemmingen» lager koden for salen første gang (én kode hele kvelden) og viser QR-koden. «Neste» viser bidragene ett og ett («Forrige bidrag», «Vis bidragene på nytt» og «Hopp over presentasjonen» før avsløringen). «Steng stemmingen om» starter nedtellingen, og «Avbryt nedtelling» stopper den. «Steng stemmingen og start juryen» låser poengene. Så juryen gruppe for gruppe («Vis hele juryen» hopper fram), internett og salen fra lavest til høyest, og pallen. Med mange bidrag: i hver runde får alle utenfor topp 5 poengene samlet i ett klikk først, som i Eurovision, og så kommer topp 5 én og én med begrunnelse. Tallet endres i Kåring eller under Admin → Innstillinger (0 viser alle enkeltvis). Når pallen er ferdig, blir Neste «Videre til neste kategori» i kåringen (foto, film, reels, og så fra starten), på kontrollen, fjernkontrollen og storskjermen. Når juryene gir poeng gruppe for gruppe, har hver jurygruppe sin egen kolonne på tavla med navnet over, og gruppen som gir poeng nå er markert. Med «Samlet» er det én Jury-kolonne, som i prototypen. En kategori uten godkjente bidrag hoppes over, og en som ikke er klargjort, klargjøres da. Fanene i Kåring velger hva storskjermen viser, så de trengs bare for å gå tilbake |
| Mange bidrag | Storskjermen krymper rutene på startsiden og legger tavla i to kolonner (fra 10 bidrag), og skalerer den ned, så alt får plass i vinduet. Det gjelder også på iPad. Får alt plass, er visningen som i prototypen |
| Underveis | «Angre siste steg» går ett steg tilbake i visningen (ikke i poengene). Fjernkontrollen har stor QR-kode, pause og alle vinnere. Klikkeren (pil eller Page Up/Down, B for pause, Q for QR-kode, V for alle vinnere, F for fullskjerm) virker på PC-en med `/skjerm` eller `/kontroll`. På iPhone, der Safari ikke har fullskjerm for nettsider, dekker storskjermen hele vinduet i stedet, og adresselinjen blir stående. Formel, vekter og premier kan endres i Kåring og lagres i innstillingene. Fanfaren spilles på maskinen der den er slått på. Konfetti og fyrverkeri på pallen vises også når maskinen har «Reduser bevegelse» eller animasjonseffektene av, som i prototypen |
| Hvis mobilene svikter | Tell med håndsopprekning og legg inn tallene under «Stemmer for hånd» før avsløringen. Det logges, og resultatet merkes |

Poengene regnes én gang, når avsløringen starter, og tallene fra salen lagres i D1 (`hall_tallies`). Starten på
avsløringen kan ikke angres.

## Publisering på hpgt.com

Etter kåringen: velg hva som skal med på `/admin/publiser`. «Forhåndsvis siden» åpner `/admin/publiser/visning` i en
ny fane, med siden formatert omtrent som på hpgt.com (stilene i `public/assets/preview.css` er et utdrag av
`src/design/style.css` i hpgt-web, og oppdateres når designet der endres). «Send til hpgt.com» lager pull requesten. Bildene
skaleres i nettleseren til maks 2400 px som JPEG uten EXIF og GPS. Pull requesten i hpgt-web har siden
`src/content/pages/konkurranser/ÅR.md` og bildene under `public/media/competitions/ÅR/entries/`. En med tilgang til hpgt-web ser over og
fletter. Videoene blir liggende i R2 og lenkes fra YouTube og Instagram.

Uten GitHub-appen: «Last ned pakke» gir en ZIP med de samme stiene, som pakkes ut i roten av hpgt-web og legges inn i
en pull request for hånd.

### GitHub-appen «HPGT Competition» (manuelt, én gang)

1. hpgt-com → Settings → Developer settings → GitHub Apps → New GitHub App: navn «HPGT Competition», Webhook av, «Only on
   this account». Repository permissions: Contents og Pull requests = Read and write. Ingenting annet.
2. Generate a private key, og Install App → hpgt-com → «Only select repositories» → hpgt-web.
3. App ID og installasjons-ID settes i `GH_APP_ID` og `GH_APP_INSTALLATION_ID` i `wrangler.jsonc` i en pull request (ikke
   hemmelige). Nøkkelen settes som secret, og `.pem`-fila slettes etterpå:

   ```bash
   npx wrangler secret put GITHUB_APP_PRIVATE_KEY < hpgt-competition.pem
   ```

   Eller i dashbordet: Workers & Pages → competition (og competition-staging) → Settings → Variables and Secrets.
   Appen har App ID 5971114 og installasjons-ID 186952805.

4. Appen legges i `github.json` i operations (`org.apps`), med hpgt-web i `manual`.
5. For «Meld fra»: under appen → Permissions settes **Issues** til Read and write, og de nye rettighetene godtas i
   installasjonen (Install App → hpgt-com → Configure). Under Repository access legges `form-submissions` til ved siden
   av hpgt-web. Til det er gjort, svarer skjemaet at det ikke kan ta imot meldinger. Det viser ingen e-postadresse: alt skal gå til
   sakene i `form-submissions`.

### Innlogging med Google (manuelt, én gang)

1. console.cloud.google.com → nytt prosjekt `hpgt-competition` i organisasjonen hpgt.com.
2. APIs & Services → OAuth consent screen (Google Auth Platform): appnavn «Foto- og videokonkurransen – HPGT» (likt tittelen
   på forsiden, som Google krever), logoen til HPGT (kvadratisk, 120×120), brukertype **External**,
   e-post for støtte og utvikler `konkurranse@hpgt.com`, autorisert domene `hpgt.com`. Scopes: bare `openid`, `email` og `profile` (krever ikke
   verifisering). Publiser appen (In production), ellers kan bare testbrukere logge inn.
3. Clients → Create client → **Web application**, navn «konkurranse.hpgt.com». Authorized redirect URIs:
   `https://konkurranse.hpgt.com/logg-inn/google/svar` og `https://konkurranse-test.hpgt.com/logg-inn/google/svar`.
4. Klient-ID-en settes i `GOOGLE_CLIENT_ID` i `wrangler.jsonc` for begge miljøene, i en pull request. Hemmeligheten
   settes som secret `GOOGLE_CLIENT_SECRET` på begge Workerne (Workers & Pages → Settings → Variables and Secrets).

Prosjektet heter `hpgt-competition` og ligger i organisasjonen hpgt.com. Klienten heter «konkurranse.hpgt.com».
Til merkevaren er bekreftet hos Google (Branding → Verify Branding), viser Google adressen til siden i stedet for
appnavnet og logoen. Hjemmesiden er https://konkurranse.hpgt.com (forsiden forklarer formålet og lenker til
personvernerklæringen), og personvernerklæringen https://konkurranse.hpgt.com/personvern. Bytter dere navn eller logo,
må merkevaren verifiseres på nytt, og navnet må fortsatt stå på forsiden. Eiere i prosjektet er personer (Owner).
konkurranse@hpgt.com har OAuth Config Editor og Viewer, nok til å endre navn, logo og støtteadresse. hpgt.com er allerede bekreftet i Search Console (posten `google-site-verification`).
Er `GOOGLE_CLIENT_ID` tom, vises bare lenken på e-post.

### Innlogging med Microsoft (manuelt, én gang)

Beslutning 0010. Krever en katalog (tenant) i Microsoft Entra. Den som registrerer appen, må minst være
*Application Developer* der.

1. https://entra.microsoft.com → **Entra ID** → **App registrations** → **New registration**.
   - Name: `Konkurranse HPGT` (vises når folk logger inn).
   - Supported account types: **Any Entra ID Tenant + Personal Microsoft accounts**.
   - Redirect URI: plattform **Web**, `https://konkurranse.hpgt.com/logg-inn/microsoft/svar`.
2. **Authentication** → under Web → **Add URI**: `https://konkurranse-test.hpgt.com/logg-inn/microsoft/svar`. Lagre.
   Ikke slå på *Access tokens* eller *ID tokens* (implicit flow): appen bruker kodeflyten.
3. **Token configuration** → **Add optional claim** → **ID** → kryss av `email` og `xms_edov` → Add. Godta at
   Microsoft Graph-tillatelsen `email` legges til. Uten `xms_edov` kommer bare personlige kontoer inn.
4. **API permissions**: Microsoft Graph, delegert, `openid`, `email` og `profile` (og `User.Read`, som er der fra før).
   Ingen krever godkjenning fra en administrator.
5. **Branding & properties**: Home page URL `https://konkurranse.hpgt.com`, Privacy statement URL
   `https://konkurranse.hpgt.com/personvern`, Terms of service URL `https://konkurranse.hpgt.com/regler`, logoen til HPGT.
6. **Certificates & secrets** → **Client secrets** → **New client secret**, beskrivelse `konkurranse.hpgt.com`,
   utløp 24 måneder. Kopier **Value** (ikke Secret ID) med en gang: den vises bare én gang.
7. Verdien settes som secret `MICROSOFT_CLIENT_SECRET` på Workerne `competition` og `competition-staging`
   (Workers & Pages → Settings → Variables and Secrets → Add → Secret).
8. **Application (client) ID** fra Overview settes i `MICROSOFT_CLIENT_ID` i `wrangler.jsonc` for begge miljøene, i en
   pull request. Den er ikke hemmelig.

Registreringen (alt unntatt hemmeligheten og logoen) er kode i `infra/entra/` i operations, og endres der, ikke i
portalen. Utløpsdatoen for hemmeligheten står i `expiry.json` i operations.

App-registreringen ligger i klubbens katalog `hpgtcom.onmicrosoft.com` (Harstad Hang- og Paragliderklubb), som også brukes til Microsoft for Nonprofits. hpgt.com er ikke lagt inn som domene i Entra, fordi e-posten ligger i Google Workspace.

Er `MICROSOFT_CLIENT_ID` tom, vises ikke knappen. Utløpsdatoen for hemmeligheten står under Certificates & secrets;
lag en ny før den går ut, bytt secreten på begge Workerne og slett den gamle.

### E-post gjennom Resend (manuelt, én gang)

1. resend.com → konto for klubben → Domains → Add domain `hpgt.com`, region **eu-west-1 (Ireland)**.
2. Resend viser postene for domenet: MX og SPF for `send.hpgt.com` og DKIM for `resend._domainkey.hpgt.com`. De legges i
   `dns_records` i `infra/hpgt.com/terraform.tfvars` i operations (pull request), og domenet verifiseres i Resend.
   SPF, MX og DMARC for hpgt.com endres ikke.
3. API Keys → Create → *Sending access*, bare domenet hpgt.com. Settes som secret `RESEND_API_KEY` på begge Workerne.

Domenet er bekreftet og API-nøkkelen heter `competition-worker` (29.11.2026). Returadressen er under
`rsend.hpgt.com`, og DKIM er signert for hpgt.com.

Gratisplanen gir 100 e-poster per dag og 3 000 per måned. Når grensen er nådd, får brukeren beskjed om å prøve igjen
senere, og `email-failed` med `RESEND_429` står i loggen.

### «Meld fra»

`/meld-fra` (lenken nederst på hver side) tar imot feil, forslag, spørsmål og sikkerhetsproblemer. Hver melding blir en
sak med etiketten `konkurranse` i det private repoet `hpgt-com/form-submissions`, sammen med innsendingene fra skjemaene
på hpgt.com. Saken lukkes og slettes når den er behandlet. Sikkerhetsproblemer har «Sikkerhet» i tittelen.

## Sikkerhetskopi og nytt år

`/admin/aar`:

- **Sikkerhetskopi** (`konkurranse-ÅR-dato.json`): alle tabellene unntatt innlogginger, kontakter og administratorer.
  Den har poengene og stemmene, så før juryen og internettstemmingen er stengt, kan bare eierne laste den ned. Tas etter kåringen og før
  sletting, og lagres i klubbens Google Drive.
- **Gjenoppretting**: bare inn i en tom database, for eksempel etter at en konto er tapt.
- **Sletting av personopplysninger**: skjer av seg selv hver natt (cron `17 3 * * *`) når fristen er passert
  (`deleteAfterDays` etter kåringen), eller med knappen. E-postadresser, innlogginger, stemmelogg og originalfiler i R2
  slettes. Navn, titler og resultater blir stående.
- **Nullstilling til neste år**: etter publisering og sletting. Datoene flyttes ett år fram.

## Databasen (D1)

- Migreringene ligger i `migrations/` med nummer først (`0002_entries.sql`). En migrering som er kjørt, endres aldri.
  En endring er en ny fil.
- Migreringer legger bare til (nye tabeller, kolonner og indekser). Koden publiseres etter migreringene, så den
  forrige versjonen av Workeren må tåle den nye databasen. Fjerning av en kolonne går over to pull requests: først
  slutter koden å bruke den, så fjernes den.
- `npm run dev` og ende-til-ende-testene bruker en lokal database. CI kjører alle migreringene på en tom database.
- Gjenoppretting: D1 Time Travel går 7 dager tilbake på gratisplanen (30 på Workers Paid).
  `npx wrangler d1 time-travel restore competition --timestamp <tid>` kjøres av en eier, og tidspunktet og grunnen logges i en issue.

## Overvåking

- `/api/health` svarer `{"ok":true,"deletion":"ok"}` når Workeren og databasen svarer, og 503 ellers. Publiseringen
  sjekker den. `deletion` er `late` når personopplysningene skulle vært slettet for over to døgn siden, uten at den
  nattlige kjøringen har gjort det. Svaret er fortsatt 200, så overvåkingen (hpgt-com/status) må lese innholdet.
- Hver natt fjernes også utløpte innlogginger, og opplastinger som ikke ble ferdige på sju dager, trekkes tilbake (R2
  sletter delene selv etter sju dager). I loggen: `nightly-cleanup` og `scheduled-deletion`, med `-failed` ved feil.
- Workers Logs har bare Workerens egne linjer, uten Cloudflares logg per kall (`invocation_logs: false`), fordi den
  tar med IP-adresse og nettleser. Workeren logger aldri IP-adresser eller innhold fra brukerne.
- CSP-brudd rapporteres til `/api/csp-report` og logges med direktiv, vertsnavn og sti, uten spørrestreng. Maks 30
  rapporter i minuttet per IP, telt bare i minnet. Rapportene ses under Workers & Pages → `competition` →
  Observability.

## Når døgngrensen på gratisplanen nås

Kontoen deler 100 000 forespørsler til Workers per døgn med data.hpgt.com og skjemaene. Statiske filer teller ikke,
fordi Workeren bare kjører for stiene i `run_worker_first` i `wrangler.jsonc`. Når grensen nås, svarer Workeren med feil til midnatt UTC.

1. En eier oppgraderer kontoen til Workers Paid i dashbordet: Workers & Pages → Plans. Oppsettet endres ikke.
2. Svarer appen fortsatt ikke etter noen minutter: kjør «Publiser» på nytt for miljøet.
3. Under kåringen brukes stemmer for hånd i salen mens det pågår (fase 5).

## Rett før og under kåringen

Publiser aldri til drift den siste timen før kåringen eller mens den pågår. Skriptene mellomlagres i en time, så Kåring
kan bli stående med en gammel versjon mot en ny Worker. Last siden på nytt med tømt mellomlager hvis det likevel skjer.

## Rulle tilbake

- Koden: `git revert` i en pull request, og publiser. Haster det: Workers & Pages → Worker → Deployments → Rollback
  til forrige versjon, og så revert i en pull request, så `main` stemmer med det som er i drift.
- Databasen rulles ikke tilbake med koden. Se «Databasen (D1)».

## Lokalt

```bash
npm ci
npm run dev          # bygger, kjører migreringene lokalt og starter wrangler dev for testmiljøet
npm run build
npm test
npm run test:e2e     # krever bygget. CHROMIUM_PATH=<sti> bruker en installert Chromium
npm run test:visual  # skjermbildene mot prototypen, i test/visual/out/
node scripts/seed-sample.mjs --local   # eksempeldataene fra prototypen i den lokale databasen
```

Testmiljøet fylles med de samme eksempeldataene med `node scripts/seed-sample.mjs --staging --yes` (krever
`CLOUDFLARE_API_TOKEN` med D1 og R2 for testmiljøet). Alt i databasen der slettes først. Stemmene fra salen legges inn
under Kåring → «Reserve: stemmer for hånd», med tallene skriptet skriver ut.
