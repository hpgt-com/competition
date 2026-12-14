// Bygger dist/ fra public/ og kontrollerer resultatet. Stopper med feilkode ved brudd.
//
//   node scripts/build.mjs                  hodene for driftsmiljøet (konkurranse.hpgt.com)
//   node scripts/build.mjs --env staging    som over, men med X-Robots-Tag: noindex (testadressen)
//
// Steg: kopier public/ til dist/, skriv dist/_headers fra src/headers.js og dist/.well-known/security.txt, og kjør
// kontrollene i scripts/lib/checks.mjs på HTML-en, skriptene i nettleseren og Workeren.
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { headersFile } from "../src/headers.js";
import { checkHtml, checkScript, checkSecurityTxt } from "./lib/checks.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const { values } = parseArgs({ options: { env: { type: "string", default: "production" } } });
if (!["production", "staging"].includes(values.env)) throw new Error(`Ukjent miljø: ${values.env}`);

const ORIGIN = values.env === "production" ? "https://konkurranse.hpgt.com" : "https://konkurranse-test.hpgt.com";

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

await rm(dist, { recursive: true, force: true });
await cp(join(root, "public"), dist, { recursive: true });
await writeFile(join(dist, "_headers"), headersFile({ noindex: values.env !== "production" }));
// Kravene til filer brukes både i nettleseren og i Workeren: én kilde, kopiert hit
await cp(join(root, "src", "file-rules.js"), join(dist, "assets", "js", "file-rules.js"));
await cp(join(root, "src", "mp4.js"), join(dist, "assets", "js", "mp4.js"));
// Skriftene fra @fontsource (SIL Open Font License), bare latin og bare vektene site.css bruker
const FONTS = { barlow: [400, 500, 600, 700], "barlow-condensed": [600, 700, 800] };
await mkdir(join(dist, "assets", "fonts"), { recursive: true });
for (const [family, weights] of Object.entries(FONTS)) {
  for (const w of weights) {
    await cp(join(root, "node_modules", "@fontsource", family, "files", `${family}-latin-${w}-normal.woff2`), join(dist, "assets", "fonts", `${family}-latin-${w}-normal.woff2`));
  }
  await cp(join(root, "node_modules", "@fontsource", family, "LICENSE"), join(dist, "assets", "fonts", `${family}-LICENSE.txt`));
}

// Testmodusen (E2E_TEST_MODE) settes bare av ende-til-ende-testene med --var, aldri i oppsettet som publiseres
if (/E2E_TEST_MODE/.test(await readFile(join(root, "wrangler.jsonc"), "utf8"))) {
  console.error("wrangler.jsonc kan ikke inneholde E2E_TEST_MODE");
  process.exit(1);
}

// Eierne av admin (ADMIN_OWNERS, beslutning 0008) er e-postadresser og settes som hemmelighet på Workeren, aldri i repoet
if (/ADMIN_OWNERS/.test(await readFile(join(root, "wrangler.jsonc"), "utf8"))) {
  console.error("wrangler.jsonc kan ikke inneholde ADMIN_OWNERS: sett den med `wrangler secret put ADMIN_OWNERS`");
  process.exit(1);
}

// security.txt (RFC 9116): Expires ett år fram ved hver publisering, så filen ikke går ut så lenge appen publiseres
const expires = new Date(Date.now() + 365 * 86_400_000).toISOString();
const securityTxt = [
  "Contact: https://github.com/hpgt-com/competition/security/advisories/new",
  "Contact: mailto:konkurranse@hpgt.com",
  `Expires: ${expires}`,
  "Policy: https://github.com/hpgt-com/competition/blob/main/SECURITY.md",
  "Preferred-Languages: no, en",
  `Canonical: ${ORIGIN}/.well-known/security.txt`,
  "",
].join("\n");
await mkdir(join(dist, ".well-known"), { recursive: true });
await writeFile(join(dist, ".well-known", "security.txt"), securityTxt);

const errors = [...checkSecurityTxt(securityTxt)];
for await (const file of walk(dist)) {
  const name = relative(root, file);
  if (file.endsWith(".html")) errors.push(...checkHtml(name, await readFile(file, "utf8")));
  if (file.endsWith(".js") || file.endsWith(".mjs")) errors.push(...checkScript(name, await readFile(file, "utf8")));
}
for await (const file of walk(join(root, "src"))) {
  if (file.endsWith(".js")) errors.push(...checkScript(relative(root, file), await readFile(file, "utf8")));
}

if (errors.length) {
  console.error(`Bygget stoppet av ${errors.length} feil:\n${errors.map((e) => `  ${e}`).join("\n")}`);
  process.exit(1);
}
console.log(`dist/ bygget for ${values.env} (${ORIGIN}).`);
