// Kontrollene i bygget (scripts/build.mjs), som rene funksjoner så de kan enhetstestes (test/checks.test.js).
// Hver funksjon gir en liste med feil. Tom liste betyr i orden.

// HTML: ingen innebygd kode, siden har språk, og ingen adresser som kjører kode (web-security.md, accessibility-ux.md)
export function checkHtml(name, html) {
  const errors = [];
  // Hver <script> leses fram til neste </script ...> (også med mellomrom eller attributter før >), eller til slutten av
  // fila hvis den mangler. Et skript uten src, eller med innhold, stoppes.
  const open = /<script\b([^>]*)>/gi;
  const close = /<\/script[^>]*>/gi;
  for (let m; (m = open.exec(html)); ) {
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    const content = html.slice(open.lastIndex, end ? end.index : html.length);
    if (!/\bsrc\s*=/i.test(m[1])) errors.push(`${name}: <script> uten src (innebygd skript)`);
    else if (content.trim()) errors.push(`${name}: <script src> med innhold`);
    if (end) open.lastIndex = close.lastIndex;
  }
  if (/<style\b/i.test(html)) errors.push(`${name}: <style> (innebygd stilark)`);
  if (/\sstyle\s*=/i.test(html)) errors.push(`${name}: style-attributt`);
  if (/\son[a-z]+\s*=/i.test(html)) errors.push(`${name}: hendelsesattributt (on...=)`);
  if (/(?:href|src|action)\s*=\s*["']?\s*javascript:/i.test(html)) errors.push(`${name}: javascript:-adresse`);
  if (!/<html\b[^>]*\blang="nb"/i.test(html)) errors.push(`${name}: <html lang="nb"> mangler`);
  if (!/<meta\s+name="viewport"/i.test(html)) errors.push(`${name}: viewport mangler`);
  if (!/<title>[^<]+<\/title>/i.test(html)) errors.push(`${name}: <title> mangler`);
  return errors;
}

// Skript: ingen HTML fra strenger (web-security.md, «Kode i nettleseren»)
const UNSAFE_DOM = /\.(innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(|\bdocument\.write(ln)?\s*\(|\beval\s*\(|\bnew\s+Function\s*\(/;

export function checkScript(name, source) {
  const errors = [];
  source.split("\n").forEach((line, i) => {
    if (line.trim().startsWith("//")) return;
    if (UNSAFE_DOM.test(line)) errors.push(`${name}:${i + 1}: setter HTML eller kode fra en streng`);
  });
  return errors;
}

// security.txt etter RFC 9116: Contact, Expires i framtiden og innen ett år, og Canonical
export function checkSecurityTxt(text, now = new Date()) {
  const errors = [];
  const fields = text.split("\n").filter(Boolean).map((l) => l.split(/:\s(.*)/s).slice(0, 2));
  const get = (n) => fields.filter(([k]) => k === n).map(([, v]) => v);
  if (get("Contact").length === 0) errors.push("security.txt: Contact mangler");
  const expires = get("Expires");
  if (expires.length !== 1) errors.push("security.txt: Expires skal stå én gang");
  else {
    const t = new Date(expires[0]);
    if (Number.isNaN(t.getTime())) errors.push("security.txt: Expires er ikke en dato");
    else if (t <= now) errors.push("security.txt: Expires er passert");
    else if (t - now > 366 * 86_400_000) errors.push("security.txt: Expires er mer enn ett år fram");
  }
  if (get("Canonical").length === 0) errors.push("security.txt: Canonical mangler");
  return errors;
}
