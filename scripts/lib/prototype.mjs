// Henter eksempeldataene fra reference/prototype.html: SAMPLE, AV, SAMPLE_GROUPS og sampleState(), og art() som tegner
// plassholderbildene. Koden kjøres som den står i prototypen, uten nettleser, så eksempeldataene i appen alltid er de
// samme som i prototypen. Brukes av scripts/seed-sample.mjs og den visuelle sammenligningen (test/visual/).
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../reference/prototype.html", import.meta.url), "utf8");
const from = source.indexOf("const PTS=[");
const to = source.indexOf("const subFor=");
if (from < 0 || to < 0) throw new Error("Fant ikke eksempeldataene i reference/prototype.html");

export function loadPrototype() {
  // Bare definisjoner: $ og esc bruker document først når de kalles, og det gjør ikke sampleState
  const make = new Function(`${source.slice(from, to)}; return { PTS, CATS, CRIT, SAMPLE, AV, SAMPLE_GROUPS, POP, WEBPOP, sampleState, art };`);
  return make();
}

// Eksempeltilstanden prototypen starter med (datasettet «anon»), med stemmene fra simulate()
export function sampleState() {
  return loadPrototype().sampleState("anon");
}
