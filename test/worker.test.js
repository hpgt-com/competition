// Workeren uten nettleser: ruting, metoder, statuskoder og hoder, med D1 og ASSETS som stubber
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { parseReports } from "../src/worker/index.js";

const env = (db = { prepare: () => ({ first: async () => 1 }) }) => ({
  ENVIRONMENT: "production",
  DB: db,
  ASSETS: { fetch: async () => new Response("asset", { status: 200 }) },
});
const call = (path, init, e = env()) => worker.fetch(new Request(`https://konkurranse.hpgt.com${path}`, init), e);

test("helsesjekk med og uten database", async () => {
  const ok = await call("/api/health");
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-security-policy"), /^default-src 'none'/);
  const down = await call("/api/health", {}, env({ prepare: () => ({ first: async () => { throw new Error("nede"); } }) }));
  assert.equal(down.status, 503);
  assert.deepEqual(await down.json(), { ok: false, deletion: "unknown" });
});

test("testmiljøet får noindex på Workerens svar", async () => {
  const res = await call("/api/health", {}, { ...env(), ENVIRONMENT: "staging" });
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("405 med Allow, 404 under /api/, ellers statiske filer", async () => {
  const res = await call("/api/health", { method: "DELETE" });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET, HEAD");
  assert.equal((await call("/api/x")).status, 404);
  assert.equal(await (await call("/assets/site.css")).text(), "asset");
});

test("helsesjekken tåler at databasen mangler", async () => {
  const broken = { ...env(), DB: null };
  // DB er null: helsesjekken fanger feilen selv og gir 503
  assert.equal((await call("/api/health", {}, broken)).status, 503);
});

test("rapportene tolkes i begge formatene og bare med sti", () => {
  const old = JSON.stringify({ "csp-report": { "document-uri": "https://k/stem?kode=1", "effective-directive": "img-src" } });
  assert.deepEqual(parseReports(old), [{ directive: "img-src", path: "/stem" }]);
  const api = JSON.stringify([{ type: "csp-violation", body: { documentURL: "https://k/a/b?x", effectiveDirective: "script-src-elem" } }]);
  assert.deepEqual(parseReports(api), [{ directive: "script-src-elem", path: "/a/b" }]);
  assert.deepEqual(parseReports("ikke json"), []);
  assert.deepEqual(parseReports(JSON.stringify({ "csp-report": { "effective-directive": "<script>" } })), []);
  const weird = JSON.stringify({ "csp-report": { "document-uri": "https://k/a%20b<x>", "effective-directive": "img-src" } });
  assert.deepEqual(parseReports(weird), [{ directive: "img-src", path: "(ukjent)" }]);
});
