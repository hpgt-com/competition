// Brannmurregelen «konkurranse.hpgt.com: ukjente metoder og stier» i sonen hpgt.com blokkerer alle stier som ikke står
// i listen under. Listen er en kopi av regelen i hpgt-com/operations (infra/hpgt.com/terraform.tfvars), og de to må
// endres sammen. Testen stopper en ny rute som ikke slipper gjennom regelen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const FIREWALL_EXACT = ["/", "/regler", "/personvern", "/delta", "/logg-inn", "/logg-ut", "/mine", "/send-inn", "/stem",
  "/stem-nett", "/jury", "/admin", "/skjerm", "/kontroll", "/fjernkontroll", "/meld-fra", "/404.html", "/favicon.ico"];
const FIREWALL_PREFIXES = ["/assets/", "/.well-known/", "/api/", "/ws/", "/logg-inn/", "/mine/", "/jury/", "/stem-nett/",
  "/admin/", "/skjerm/", "/cdn-cgi/"];
const FIREWALL_METHODS = ["GET", "HEAD", "POST", "PUT"];

const allowed = (path) => FIREWALL_EXACT.includes(path) || FIREWALL_PREFIXES.some((p) => path.startsWith(p));

// Bare hele linjer med kommentarer i wrangler.jsonc, så adresser med // i strengene blir stående
const wrangler = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, ""));

test("alle stiene i run_worker_first slipper gjennom brannmurregelen", () => {
  for (const pattern of wrangler.assets.run_worker_first) {
    const path = pattern.endsWith("/*") ? pattern.slice(0, -1) + "x" : pattern;
    assert.ok(allowed(path), `${pattern} blokkeres av brannmurregelen. Legg stien inn i operations først.`);
  }
});

test("de statiske filene slipper gjennom brannmurregelen", () => {
  for (const entry of readdirSync(new URL("../public/", import.meta.url), { withFileTypes: true })) {
    const path = entry.name === "index.html" ? "/" : `/${entry.name}${entry.isDirectory() ? "/x" : ""}`;
    assert.ok(allowed(path), `public/${entry.name} blokkeres av brannmurregelen.`);
  }
  assert.ok(allowed("/.well-known/security.txt"));
});

test("metodene appen bruker, slipper gjennom brannmurregelen", () => {
  const source = readFileSync(new URL("../src/worker/index.js", import.meta.url), "utf8");
  const methods = new Set([...source.matchAll(/\b(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS):/g)].map((m) => m[1]));
  for (const m of methods) assert.ok(FIREWALL_METHODS.includes(m), `${m} blokkeres av brannmurregelen.`);
});
