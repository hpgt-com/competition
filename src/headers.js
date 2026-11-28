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

// Hodene på alle svar, både statiske filer og Workeren.
export function securityHeaders({ noindex = false } = {}) {
  return {
    "Content-Security-Policy": csp(),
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
