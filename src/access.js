// Oppdelt tilgang i admin (beslutning 0008): delene av admin, de ferdige oppsettene og hvilken del hver adresse hører
// til. Uten avhengigheter, så både Workeren (src/worker/admins.js) og sidene (src/pages/arr.js) kan bruke den.
// Delene av admin: nøkkel, navn og hva delen gir tilgang til. Samme som i den klikkbare prototypen (reference/design-2027).
export const AREAS = [
  ["bidrag", "Bidrag", "Se bidragene og godkjenne eller avvise dem"],
  ["jury", "Jury", "Jurygruppene, påminnelser og vurderingene"],
  ["karing", "Kåring", "Fjernkontrollen og storskjermen"],
  ["oppsett", "Oppsett", "Innstillinger, premier, kontakter og medlemsliste"],
  ["publiser", "Publisering", "Legge ut bidrag og resultater på hpgt.com"],
  ["data", "Sikkerhetskopi og logg", "Laste ned alt, starte nytt år og lese loggen"],
];
export const ALL_AREAS = AREAS.map(([k]) => k);
// Ferdige oppsett: navn, delene og en beskrivelse som vises i admin
export const PRESETS = [
  ["Godkjenner", ["bidrag"], "Ser bidragene og godkjenner eller avviser dem. Ser navn og e-post til innsenderne for å sjekke medlemskapet. Ingenting annet i admin."],
  ["Kåringsleder", ["karing"], "Styrer kåringen med fjernkontrollen og åpner storskjermen. Ser ikke bidragene som venter, og ingen e-postadresser."],
  ["Administrator", ALL_AREAS, "Alt i admin: bidrag, jury, kåring, oppsett, publisering, sikkerhetskopi og logg. Kan ikke endre hvem som har tilgang."],
];
export const parseAreas = (value) => {
  const list = Array.isArray(value) ? value : String(value ?? "").split(",");
  return ALL_AREAS.filter((a) => list.includes(a));
};
export const presetName = (areas) => PRESETS.find(([, a]) => a.length === areas.length && a.every((x) => areas.includes(x)))?.[0] ?? (areas.length ? "Egendefinert" : "Ingen tilgang");

// Hvilken del en adresse hører til. «home» og «mer» er sider alle kan åpne (de viser bare det personen har tilgang
// til), og «all» krever alle delene. Ukjente adresser krever alle delene, så en ny side aldri blir åpen ved en feil.
export function areaFor(pathname) {
  const p = String(pathname);
  if (p === "/admin") return "home";
  if (p === "/admin/mer") return "mer";
  if (/^\/admin\/bidrag\/[^/]+\/fil$/.test(p)) return ["bidrag", "publiser"];
  if (p.startsWith("/admin/bidrag")) return "bidrag";
  if (p.startsWith("/admin/jury")) return "jury";
  if (/^\/skjerm\/sponsor\//.test(p)) return ["karing", "oppsett", "jury"];
  if (p.startsWith("/skjerm") || p === "/ws/skjerm" || p === "/kontroll" || p === "/fjernkontroll" || p.startsWith("/api/show")) return "karing";
  if (p.startsWith("/admin/publiser") || p === "/api/admin/publish") return "publiser";
  if (["/admin/aar", "/admin/sikkerhetskopi", "/admin/gjenopprett", "/admin/slett", "/admin/nullstill", "/admin/logg"].includes(p)) return "data";
  if (p.startsWith("/admin/tilgang") || p.startsWith("/admin/innstillinger") || p.startsWith("/admin/premier") || p.startsWith("/admin/kontakter")
    || p.startsWith("/admin/medlemmer") || p === "/api/admin/members" || p === "/admin/testfase") return "oppsett";
  return "all";
}

export function allowed(admin, area) {
  if (!admin) return false;
  if (admin.role === "owner") return true;
  const has = (a) => admin.areas.includes(a);
  if (area === "home") return true;
  if (area === "mer") return has("oppsett") || has("data");
  if (area === "all") return ALL_AREAS.every(has);
  return (Array.isArray(area) ? area : [area]).some(has);
}

// Første side personen har tilgang til, for /admin når de ikke har oversikten
export const AREA_HOME = { oppsett: "/admin", bidrag: "/admin/bidrag", jury: "/admin/jury", karing: "/kontroll", publiser: "/admin/publiser", data: "/admin/mer" };

