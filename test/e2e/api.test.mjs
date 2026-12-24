// Workerens endepunkter: metoder, statuskoder, størrelsesgrenser og at svarene ikke lekker data
// (web-security.md, «Serverløse endepunkter»).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./server.mjs";

let server;
before(async () => { server = await startServer(); });
after(() => server.close());

const req = (path, init) => fetch(server.origin + path, { redirect: "manual", ...init });

test("helsesjekken svarer med databasen tilgjengelig", async () => {
  const res = await req("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { ok: true, deletion: "ok" });
  const head = await req("/api/health", { method: "HEAD" });
  assert.equal(head.status, 200);
});

for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
  test(`helsesjekken avviser ${method} med 405`, async () => {
    const res = await req("/api/health", { method });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get("allow"), "GET, HEAD");
  });
}

test("CSP-rapporten avviser GET med 405", async () => {
  const res = await req("/api/csp-report");
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "POST");
});

test("ukjent sti under /api/ gir 404 uten detaljer", async () => {
  const res = await req("/api/admin");
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "not_found" });
});

const report = JSON.stringify({ "csp-report": { "document-uri": "http://127.0.0.1/?kode=1234", "effective-directive": "script-src-elem" } });

test("CSP-rapporten tas imot", async () => {
  const res = await req("/api/csp-report", { method: "POST", headers: { "content-type": "application/csp-report" }, body: report });
  assert.equal(res.status, 204);
});

test("CSP-rapporten logger bare direktiv og sti, ikke spørrestrengen", async () => {
  await req("/api/csp-report", { method: "POST", headers: { "content-type": "application/csp-report" }, body: report });
  await new Promise((r) => setTimeout(r, 300));
  const log = server.output();
  assert.match(log, /"directive":"script-src-elem","path":"\/"/);
  assert.doesNotMatch(log, /kode=1234/);
  assert.doesNotMatch(log, /127\.0\.0\.1.*csp/);
});

test("CSP-rapporten avviser feil innholdstype med 415", async () => {
  const res = await req("/api/csp-report", { method: "POST", headers: { "content-type": "text/plain" }, body: report });
  assert.equal(res.status, 415);
});

test("CSP-rapporten avviser for stor kropp med 413, også uten Content-Length", async () => {
  const big = "x".repeat(9 * 1024);
  const res = await req("/api/csp-report", { method: "POST", headers: { "content-type": "application/csp-report" }, body: big });
  assert.equal(res.status, 413);
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(big)); c.close(); } });
  const chunked = await req("/api/csp-report", {
    method: "POST", headers: { "content-type": "application/csp-report" }, body: stream, duplex: "half",
  });
  assert.equal(chunked.status, 413);
});

test("statiske sider tar ikke imot POST", async () => {
  const res = await req("/", { method: "POST", body: "x" });
  assert.ok([404, 405].includes(res.status), `fikk ${res.status}`);
});

for (const path of ["/regler", "/personvern"]) {
  test(`${path} lages av Workeren og tar bare imot GET og HEAD`, async () => {
    const res = await req(path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^text\/html/);
    assert.equal(res.headers.get("cache-control"), "public, max-age=300");
    const post = await req(path, { method: "POST", body: "x" });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get("allow"), "GET, HEAD");
  });
}

test("innstillinger lagret i D1 brukes i reglene", async () => {
  // Databasen er lokal og tom: standardverdiene gjelder, og fristen står som i prototypen
  const text = await (await req("/regler")).text();
  assert.match(text, /innen 15\. oktober 2027 kl\. 18:00/);
});
