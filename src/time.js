// Tidspunktene i innstillingene er norsk tid (Europe/Oslo) uten sone, for eksempel «2027-10-15T18:00». osloToUtc
// regner dem om til et UTC-tidspunkt (millisekunder), med sommertid, uansett hvilken tidssone koden kjører i.

const parts = (ms) => {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Oslo",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const o = Object.fromEntries(f.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute);
};

export function osloToUtc(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(local ?? "");
  if (!m) return NaN;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  // Forskjellen mellom norsk tid og UTC rundt tidspunktet (1 eller 2 timer)
  const offset = parts(asUtc) - asUtc;
  const guess = asUtc - offset;
  const offset2 = parts(guess) - guess;
  return asUtc - offset2;
}

// Slutten av en dato (23:59:59.999 norsk tid), for frister som bare er en dato
export function osloEndOfDay(date) {
  return osloToUtc(`${date}T00:00`) + 24 * 3600 * 1000 - 1;
}

// Testfasene i testmiljøet: appen later som klokka står midt i fasen, regnet fra datoene i innstillingene, så hele
// kjeden (innsending, jury og internettstemming, kåring) kan prøves uten å endre datoene. Rekkefølgen på datoene
// kontrolleres når innstillingene lagres (validateSettings), så tidspunktene havner i riktig fase.
export const TEST_PHASES = [
  ["", "Ekte dato"],
  ["innsending", "Innsendingen er åpen"],
  ["jury", "Juryene vurderer, og internettstemmingen er åpen"],
  ["kaaring", "Kåringen: innsending, jury og internettstemming er stengt"],
];
export function phaseInstant(settings, phase) {
  if (phase === "innsending") return osloToUtc(settings.deadline) - 24 * 3600_000;
  if (phase === "jury") return Math.round((osloToUtc(`${settings.webFrom}T00:00`) + osloToUtc(settings.webTo)) / 2);
  if (phase === "kaaring") return osloToUtc(`${settings.eventDate}T18:00`);
  return NaN;
}

// Et UTC-tidspunkt som norsk tid, «YYYY-MM-DDTHH:MM» (samme form som i innstillingene, til formatDate)
export function utcToOslo(ms) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const o = Object.fromEntries(f.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return `${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}`;
}
