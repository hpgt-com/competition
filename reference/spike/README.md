# Spike: stemmingen på konkurranse.hpgt.com

Den mest belastede delen av løsningen (stemmingen i salen) som Worker og Durable Object, med beskyttelsene på plass.
Brukes til last- og misbrukstester. Ikke produksjonskode, men utgangspunkt for `hpgt-com/competition`.

## Kjøre

```sh
npm i -D wrangler ws undici
npx wrangler dev --port 8787 --ip 127.0.0.1
node load.mjs > results.json        # alle scenarioene, eller f.eks. «node load.mjs flood»
```

`DEV=1` i `wrangler.jsonc` simulerer Turnstile (tokenet `pass` godtas) og lar testene oppgi IP i headeren
`x-test-ip`. Begge deler skal bort i produksjon.

## Scenarioer

| Navn | Hva |
|---|---|
| `hall150`, `hall400` | Salen: alle mobilene bak samme IP (wifi), stemmer i løpet av 5 s, 30 % ombestemmer seg |
| `fanout` | 1800 tilkoblede mobiler på ulike IP-er som alle får oppdateringer |
| `throughput` | 5000 stemmer så fort det går, 200 samtidige |
| `sockets` | Taket på WebSocket-forbindelser per IP (600) og totalt (2000), spam og for store meldinger |
| `bruteForce` | Gjetting av koden fra én IP mens salen stemmer |
| `stuffing` | Roboter uten Turnstile, falske økter og én mobil som stemmer mange ganger |
| `malformed` | Feil metode, opprinnelse, innholdstype, størrelse og kategori, og stemme når det er stengt |
| `flood` | 20 000 søppelforespørsler mens salen stemmer |
