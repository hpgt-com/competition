// Fyller databasen med eksempeldataene fra reference/prototype.html (SAMPLE og sampleState()): bidrag med
// plassholderbildene fra prototypen, jurygruppene med poeng, begrunnelser og levering, stemmer på internett, premier,
// innstillinger og loggen. Stemmene fra salen ligger i Durable Object-et og settes med «stemmer for hånd» i Kåring
// (scripts/lib/sample.mjs gir tallene, og den visuelle testen legger dem inn).
//
//   node scripts/seed-sample.mjs --local                 den lokale databasen og R2 (wrangler dev)
//   node scripts/seed-sample.mjs --local --persist DIR   samme, med --persist-to (ende-til-ende-testene)
//   node scripts/seed-sample.mjs --staging --yes         testmiljøet (CLOUDFLARE_API_TOKEN må være satt)
//   node scripts/seed-sample.mjs --sql FILE              bare skriv SQL-en
//
// Alt som ligger i databasen fra før, slettes. Testmiljøet krever --yes. Driftsmiljøet kan ikke fylles.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sampleData } from "./lib/sample.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);

const data = sampleData();
const sql = data.sql;

if (value("--sql")) {
  writeFileSync(value("--sql"), sql);
  console.log(`Skrev ${value("--sql")}`);
  process.exit(0);
}

const target = flag("--local") ? "local" : flag("--staging") ? "staging" : null;
if (!target) {
  console.error("Velg --local, --staging --yes eller --sql FILE");
  process.exit(1);
}
if (target === "staging" && !flag("--yes")) {
  console.error("Testmiljøet tømmes før det fylles. Kjør med --yes for å bekrefte.");
  process.exit(1);
}

const wrangler = join(process.cwd(), "node_modules", ".bin", "wrangler");
const where = target === "local" ? ["--local", ...(value("--persist") ? ["--persist-to", value("--persist")] : [])] : ["--env", "staging", "--remote"];
const bucket = target === "local" ? "competition-media" : "competition-media-staging";
const dir = mkdtempSync(join(tmpdir(), "seed-sample-"));
const run = (cmd) => execFileSync(wrangler, cmd, { stdio: ["ignore", "inherit", "inherit"] });

const sqlFile = join(dir, "seed.sql");
writeFileSync(sqlFile, sql);
run(["d1", "execute", "DB", ...where, "--file", sqlFile, "--yes"]);
for (const f of data.files) {
  const file = join(dir, f.key.replace(/\//g, "_"));
  writeFileSync(file, f.body);
  run(["r2", "object", "put", `${bucket}/${f.key}`, "--file", file, "--content-type", f.type, ...(target === "local" ? where : ["--remote", "--jurisdiction", "eu"])]);
}
console.log(`Fylte ${target === "local" ? "den lokale databasen" : "testmiljøet"}: ${data.summary}`);
console.log("Stemmene fra salen legges inn under Kåring → «Reserve: stemmer for hånd»:");
for (const [cat, counts] of Object.entries(data.hallByTitle)) console.log(`  ${cat}: ${counts.map(([t, n]) => `${t} ${n}`).join(", ")}`);
