// Sikkerhetshodene for konkurranse.hpgt.com, etter web-security.md i hpgt-com/guidelines. Én kilde for begge veier:
// scripts/build.mjs skriver dist/_headers fra denne fila (de statiske filene), og Workeren (src/worker/index.js) setter
// de samme hodene på sine egne svar. Endres et hode her, gjelder det begge steder.

export const CSP_REPORT_PATH = "/api/csp-report";

// Direktivene i CSP-en. Ingen 'unsafe-inline' eller 'unsafe-eval', og Trusted Types håndheves: sidens skript setter
// aldri HTML eller skriptadresser fra strenger. Rapportene går til Workeren på samme adresse (relativ), så testmiljøet
// rapporterer til seg selv.
export const CSP_DIRECTIVES = {
  "default-src": ["'none'"],
  "script-src": ["'self'"],
  "style-src": ["'self'"],
  "img-src": ["'self'"],
  "font-src": ["'self'"],
  "connect-src": ["'self'"],
  "manifest-src": ["'self'"],
  "form-action": ["'self'"],
  "base-uri": ["'none'"],
  "object-src": ["'none'"],
  "frame-ancestors": ["'none'"],
  "upgrade-insecure-requests": [],
  "require-trusted-types-for": ["'script'"],
  "trusted-types": ["'none'"],
  "report-uri": [CSP_REPORT_PATH],
  "report-to": ["csp"],
};

export const csp = (directives = CSP_DIRECTIVES) =>
  Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");

// Sidene med Turnstile (innlogging og stemming på nett) får laste skriptet og rammen fra Cloudflare. Turnstile lager
// sine egne Trusted Types-policyer, så «trusted-types 'none'» tas bort der, mens require-trusted-types-for står.
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
export const TURNSTILE_DIRECTIVES = (() => {
  const d = structuredClone(CSP_DIRECTIVES);
  d["script-src"] = ["'self'", TURNSTILE_ORIGIN];
  d["frame-src"] = [TURNSTILE_ORIGIN];
  delete d["trusted-types"];
  return d;
})();

// Storskjermen viser filene fra Cache Storage som blob:-adresser, så den virker selv om nettet er tregt eller borte
export const SCREEN_DIRECTIVES = (() => {
  const d = structuredClone(CSP_DIRECTIVES);
  d["img-src"] = ["'self'", "blob:"];
  d["media-src"] = ["'self'", "blob:"];
  return d;
})();

// Hodene på alle svar, både statiske filer og Workeren. turnstile: true gir CSP-en for sidene med Turnstile, og
// screen: true for storskjermen.
export function securityHeaders({ noindex = false, turnstile = false, screen = false } = {}) {
  return {
    "Content-Security-Policy": csp(turnstile ? TURNSTILE_DIRECTIVES : screen ? SCREEN_DIRECTIVES : CSP_DIRECTIVES),
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Reporting-Endpoints": `csp="${CSP_REPORT_PATH}"`,
    // Testmiljøet skal ikke i søkemotorer
    ...(noindex ? { "X-Robots-Tag": "noindex, nofollow" } : {}),
  };
}

// Innholdet i dist/_headers for de statiske filene (Workers static assets). Filene under /assets/ har faste navn, så de
// mellomlagres bare en time.
export function headersFile({ noindex = false } = {}) {
  const lines = [
    "# Laget av scripts/build.mjs fra src/headers.js. Endres der, ikke her.",
    "/*",
    ...Object.entries(securityHeaders({ noindex })).map(([name, value]) => `  ${name}: ${value}`),
    "",
    "/assets/*",
    "  Cache-Control: public, max-age=3600",
    "",
  ];
  return lines.join("\n");
}
