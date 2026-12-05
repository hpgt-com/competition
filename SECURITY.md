# Sikkerhet

## Rapportere et sikkerhetsproblem

Ikke opprett en offentlig issue. Bruk skjemaet [Meld fra](https://konkurranse.hpgt.com/meld-fra) og velg
«Sikkerhetsproblem», eller **Report a vulnerability** under fanen **Security** i dette repoet. Begge går bare til
vedlikeholderne. Beskriv hva du fant, hvordan det kan gjenskapes, og hva det påvirker. Vi svarer
så fort vi kan, men dette er et frivillig klubbprosjekt.

Rapporten kan skrives på norsk eller engelsk.

## Dette er på plass

- Alle endringer på `main` går via pull request (regelsettet «Main protection»). Force push og sletting av `main` er
  blokkert.
- Påkrevde sjekker: `build`, `e2e`, `visual` (designet som i prototypen), `dependency-review` (ingen avhengigheter med
  kjente sårbarheter) og `workflow-security` (zizmor), pluss kodeskanning med CodeQL (high eller høyere stopper merge).
- Actions er låst til commit-SHA, og Actions og npm-pakkene oppdateres månedlig av Dependabot, med en ventetid på 7
  dager (30 for hovedversjoner der økosystemet støtter det). Patch- og minor-oppdateringer av Actions og npm-pakker (også
  Wrangler og sikkerhetsoppdateringer) merges automatisk når alle påkrevde sjekker er grønne
  (`dependabot-automerge.yml`, med et token fra GitHub-appen «HPGT Competition Automation»). Hovedversjoner merges for
  hånd.
- Arbeidsflyter har bare lesetilgang som standard, og jobber ber om mer bare når de trenger det.
  `persist-credentials: false` på hver checkout.
- Hemmeligheter ligger i GitHub-miljøer som bare tillater `main`, aldri i koden. `.gitignore` blokkerer `.env` og
  nøkkelfiler.
- Secret scanning med push protection, Dependabot-varsler og sikkerhetsoppdateringer er slått på.

- Påkrevde sjekker i tillegg: `build` og `e2e` (`.github/workflows/ci.yml`).
- Appen publiseres til Cloudflare (konkurranse.hpgt.com og testadressen) av `.github/workflows/deploy.yml`, med et
  token som bare ligger i miljøene `staging` og `production`. Sikkerhetsmodellen står i
  [docs/security.md](docs/security.md).
