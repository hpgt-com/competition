// src/headers.js: én kilde for hodene på statiske filer og Workerens svar
import { test } from "node:test";
import assert from "node:assert/strict";
import { csp, securityHeaders, headersFile, CSP_DIRECTIVES } from "../src/headers.js";

test("CSP-en følger web-security.md", () => {
  const value = csp();
  assert.match(value, /^default-src 'none';/);
  assert.doesNotMatch(value, /unsafe-inline|unsafe-eval|\*/);
  assert.match(value, /require-trusted-types-for 'script'/);
  assert.match(value, /frame-ancestors 'none'/);
  assert.match(value, /report-uri \/api\/csp-report; report-to csp$/);
});

test("direktiv uten verdier skrives uten mellomrom på slutten", () => {
  assert.equal(csp({ "upgrade-insecure-requests": [] }), "upgrade-insecure-requests");
  assert.deepEqual(CSP_DIRECTIVES["upgrade-insecure-requests"], []);
});

test("noindex bare når det bes om", () => {
  assert.equal(securityHeaders()["X-Robots-Tag"], undefined);
  assert.equal(securityHeaders({ noindex: true })["X-Robots-Tag"], "noindex, nofollow");
});

test("_headers har alle hodene under /* med to mellomroms innrykk", () => {
  const text = headersFile();
  const block = text.split("\n/assets/*")[0];
  for (const [name, value] of Object.entries(securityHeaders())) assert.ok(block.includes(`\n  ${name}: ${value}`), name);
  assert.ok(!text.includes("X-Robots-Tag"));
  assert.ok(headersFile({ noindex: true }).includes("  X-Robots-Tag: noindex, nofollow"));
});
