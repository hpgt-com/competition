// Grense per nøkkel (for eksempel en IP-adresse) i et fast tidsvindu. Tellerne finnes bare i minnet i denne
// instansen av Workeren og lagres aldri, så ingen IP-adresser blir liggende (AGENTS.md). Grensen er derfor omtrentlig:
// hver instans teller for seg. Brannmuren i sonen har den grove grensen (docs/competition.md i hpgt-com/operations).
export class RateLimiter {
  constructor({ limit, windowMs, maxKeys = 10_000, now = () => Date.now() }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
    this.now = now;
    this.buckets = new Map();
  }

  // true når nøkkelen fortsatt er under grensen, og telles da
  allow(key) {
    const t = this.now();
    let bucket = this.buckets.get(key);
    if (!bucket || t - bucket.start >= this.windowMs) {
      if (!bucket && this.buckets.size >= this.maxKeys) this.prune(t);
      bucket = { start: t, count: 0 };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= this.limit) return false;
    bucket.count += 1;
    return true;
  }

  // Fjerner utløpte tellere. Er alle fortsatt gyldige, tømmes alt, så minnet aldri vokser uten tak.
  prune(t) {
    for (const [key, bucket] of this.buckets) if (t - bucket.start >= this.windowMs) this.buckets.delete(key);
    if (this.buckets.size >= this.maxKeys) this.buckets.clear();
  }
}
