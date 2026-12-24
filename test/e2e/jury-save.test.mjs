// Juryens lagring på tregt nett: endres et felt flere ganger og siden forlates med en gang, er det den siste verdien som
// lagres. Forsinkelsen lages av en liten mellomtjener og en egen nettleser, fordi avskjæringen i Playwright (helpers.mjs)
// kan miste forespørsler med keepalive fra en side som lukkes.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { chromium } from "playwright";
import { setup, loginAs } from "./helpers.mjs";

const DELAY_MS = 500;

function slowProxy(port) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (d) => chunks.push(d));
    req.on("end", () => {
      const send = () => http.request({ host: "127.0.0.1", port, path: req.url, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      }).end(Buffer.concat(chunks));
      setTimeout(send, req.url.includes("/jury/bidrag/") ? DELAY_MS : 0);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

test("den siste verdien lagres når siden forlates mens en tidligere lagring pågår", async () => {
  const env = await setup();
  const proxy = await slowProxy(new URL(env.origin).port);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    await env.sql(`INSERT INTO users (id, email, name) VALUES ('u', 'u@example.com', 'U');
      INSERT INTO entries (id, user_id, category, title, url, status, file_key, file_name, file_type, file_size, part_size, consent_at)
        VALUES ('00000000-0000-4000-8000-000000000001', 'u', 'foto', 'Nordlys', '', 'approved', 'k', 'f.png', 'image/png', 1, 5242880, '2026-01-01T00:00:00.000Z');
      INSERT INTO jury_groups (id, name, email, members) VALUES ('00000000-0000-4000-8000-00000000000a', 'Juryen', 'jury@example.com', '["Kari"]')`);
    const login = await (await env.newContext()).newPage();
    await loginAs(env, login, "jury@example.com", "Kari", "/jury");

    const context = await browser.newContext();
    await context.addCookies(await login.context().cookies());
    const page = await context.newPage();
    const origin = `http://localhost:${proxy.address().port}`;
    await page.goto(`${origin}/jury`);
    await page.locator("#jMember").selectOption("Kari");
    const c4 = page.locator('input[name="c4"]');
    for (const v of ["9", "10", "7"]) {
      await c4.fill(v);
      await c4.press("Tab");
    }
    await page.goto(`${origin}/regler`);
    await new Promise((r) => setTimeout(r, 3 * DELAY_MS));
    assert.deepEqual((await env.sql("SELECT c4 FROM jury_scores")).map((r) => r.c4), [7]);
  } finally {
    await browser.close();
    proxy.closeAllConnections();
    proxy.close();
    await env.close();
  }
});
