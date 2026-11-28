// Sikkerhetshodene på det som publiseres: statiske sider, filer, 404-siden og Workerens egne svar
// (web-security.md, «Hoder»). Hodene kommer fra src/headers.js begge veier.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./server.mjs";

const PATHS = {
  "/": 200,
  "/assets/site.css": 200,
  "/.well-known/security.txt": 200,
  "/finnes-ikke": 404,
  "/api/health": 200,
  "/api/finnes-ikke": 404,
  "/regler": 200,
  "/personvern": 200,
};

let server;
before(async () => { server = await startServer(); });
after(() => server.close());

const directives = (csp) =>
  Object.fromEntries(csp.split(";").map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([n, ...v]) => [n, v]));

for (const [path, status] of Object.entries(PATHS)) {
  test(`sikkerhetshoder på ${path}`, async () => {
    const res = await fetch(server.origin + path, { redirect: "manual" });
    assert.equal(res.status, status);
    const h = res.headers;
    const csp = h.get("content-security-policy") ?? "";
    assert.ok(!csp.includes(","), `CSP er slått sammen fra flere regler: ${csp}`);
    const d = directives(csp);
    assert.deepEqual(d["default-src"], ["'none'"]);
    assert.deepEqual(d["script-src"], ["'self'"]);
    assert.deepEqual(d["style-src"], ["'self'"]);
    assert.deepEqual(d["frame-ancestors"], ["'none'"]);
    assert.deepEqual(d["object-src"], ["'none'"]);
    assert.deepEqual(d["require-trusted-types-for"], ["'script'"]);
    assert.deepEqual(d["report-uri"], ["/api/csp-report"]);
    assert.ok(!/unsafe-(inline|eval)/.test(csp), "ingen unsafe-inline eller unsafe-eval");
    assert.equal(h.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
    assert.equal(h.get("x-content-type-options"), "nosniff");
    assert.equal(h.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(h.get("permissions-policy") ?? "", /camera=\(\)/);
    assert.equal(h.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(h.get("cross-origin-resource-policy"), "same-origin");
    assert.equal(h.get("reporting-endpoints"), 'csp="/api/csp-report"');
    assert.equal(h.get("x-robots-tag"), null, "driftsmiljøet skal kunne indekseres");
    assert.equal(h.get("set-cookie"), null, "ingen informasjonskapsler");
  });
}

test("security.txt er gyldig og peker til repoet", async () => {
  const text = await (await fetch(`${server.origin}/.well-known/security.txt`)).text();
  assert.match(text, /^Contact: https:\/\/github\.com\/hpgt-com\/competition\/security\/advisories\/new$/m);
  assert.match(text, /^Canonical: https:\/\/konkurranse\.hpgt\.com\/\.well-known\/security\.txt$/m);
  const expires = new Date(text.match(/^Expires: (.+)$/m)[1]);
  assert.ok(expires > new Date(), "Expires er i framtiden");
});
