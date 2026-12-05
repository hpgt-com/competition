// Alle kontrollene som de påkrevde sjekkene og den visuelle sammenligningen kjører, i én kommando før pull requesten:
// bygget (begge miljøene), enhetstestene, ende-til-ende med axe og den visuelle sammenligningen med prototypen.
//
//   npm run check            alt
//   npm run check -- --quick bare bygget og enhetstestene (raskt, underveis)
//
// Stopper ved første feil og skriver en oppsummering. Playwright bruker CHROMIUM_PATH hvis den er satt.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const quick = process.argv.includes("--quick");

const steps = [
  ["Bygget for testmiljøet", ["node", "scripts/build.mjs", "--env", "staging"]],
  ["Bygget for driftsmiljøet", ["npm", "run", "build"]],
  ["Enhetstestene", ["npm", "test"]],
  ...(quick ? [] : [
    ["Ende-til-ende med axe", ["npm", "run", "test:e2e"]],
    ["Visuell sammenligning med prototypen", ["npm", "run", "test:visual"]],
  ]),
];

const results = [];
for (const [name, [cmd, ...args]] of steps) {
  console.log(`\n=== ${name} ===`);
  const started = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
  const seconds = Math.round((Date.now() - started) / 1000);
  results.push([name, r.status === 0, seconds]);
  if (r.status !== 0) break;
}

console.log("\n=== Oppsummering ===");
for (const [name, ok, seconds] of results) console.log(`${ok ? "OK  " : "FEIL"} ${name} (${seconds} s)`);
for (const [name] of steps.slice(results.length)) console.log(`-    ${name} (ikke kjørt)`);
const ok = results.length === steps.length && results.every(([, passed]) => passed);
console.log(ok ? "\nAlt er grønt." : "\nRett feilen over og kjør på nytt.");
process.exitCode = ok ? 0 : 1;
