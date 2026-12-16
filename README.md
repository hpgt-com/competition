# Konkurranseappen

Appen for foto- og videokonkurransen til Harstad Hang- og Paragliderklubb på konkurranse.hpgt.com: innsending, jury,
stemming i salen, kåring på storskjerm og publisering av resultatene på hpgt.com.

- [Plan for byggingen](docs/build-plan.md)
- [Arkitektur](docs/architecture.md) og [beslutninger](docs/decisions/)
- [Drift](docs/operations.md) og [sikkerhet](docs/security.md)
- [Prototypen](reference/prototype.html) og [den nye designen](reference/design-2027/index.html) (åpne filene i en nettleser) og [spiken for stemmingen](reference/spike/README.md)

## Kom i gang

Node 22 (`.nvmrc`). Kommandoene står i [AGENTS.md](AGENTS.md#kommandoer), og publisering og oppsett i
[docs/operations.md](docs/operations.md).

```bash
npm ci
npm run dev
```

## Mapper

| Mappe | Innhold |
|---|---|
| `public/` | Statiske sider, stilark, ikoner og skript for nettleseren (`assets/js/`). Kopieres til `dist/` av bygget |
| `src/headers.js` | Sikkerhetshodene, felles for statiske filer og Workeren |
| `src/scoring.js` | Poengberegningen |
| `src/settings.js` | Innstillingene for året |
| `src/file-rules.js` | Kravene til filene, felles for nettleseren og Workeren |
| `src/show.js`, `src/worker/room.js` | Kåringen: tilstanden og `VoteRoom` |
| `test/load/` | Lasttestene for stemmingen i salen (`npm run test:load`) |
| `src/publish.js` | Konkurransesiden for hpgt-web |
| `src/pages/` | Reglene og personvernerklæringen, laget på serveren |
| `src/worker/` | Workeren (`/api/*`) |
| `migrations/` | D1-migreringene |
| `scripts/` | Bygget (`build.mjs`) og kontrollene i det (`lib/checks.mjs`), kontrollen av signaturene til pakkene (`audit-signatures.mjs`), og alle kontrollene før en pull request (`check.mjs`) |
| `test/` | Enhetstester, og ende-til-ende og tilgjengelighet i `test/e2e/` |
| `deploy/` | Bare Wrangler, for publiseringen |
| `reference/` | Prototypen og spiken. Fasit for oppførsel, ikke produksjonskode |

## Sikkerhet

Se [SECURITY.md](SECURITY.md).
