// Salen kan stemme i alle kategoriene som er åpne samtidig, som i prototypen, ikke bare i den som er valgt i Kåring.
// Stemmen telles i kategorien bidraget hører til.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.mjs";

let env;
before(async () => { env = await setup({ sample: true }); });
after(() => env.close());

test("stemmer i film og reels telles der, mens foto er valgt i Kåring", async () => {
  const admin = { origin: env.origin, "content-type": "application/json", "x-test-admin": "admin@example.com" };
  const cmd = async (action, args = {}) => (await fetch(`${env.origin}/api/show`, { method: "POST", headers: admin, body: JSON.stringify({ action, ...args }) })).json();
  let code;
  for (const cat of ["film", "reels", "foto"]) {
    await cmd("category", { cat });
    await cmd("prepare");
    code = (await cmd("open")).code ?? code;
  }
  assert.match(code, /^\d{6}$/);
  const [film] = await env.sql("SELECT id FROM entries WHERE category = 'film' AND status = 'approved' ORDER BY created_at LIMIT 1");
  const [reels] = await env.sql("SELECT id FROM entries WHERE category = 'reels' AND status = 'approved' ORDER BY created_at LIMIT 1");

  let cookie = "";
  const vote = async (entry) => {
    const r = await fetch(`${env.origin}/stem`, {
      method: "POST", redirect: "manual",
      headers: { origin: env.origin, "content-type": "application/x-www-form-urlencoded", "x-test-ip": "10.0.0.7", ...(cookie ? { cookie } : {}) },
      body: new URLSearchParams({ code, entry, "cf-turnstile-response": "test-pass" }),
    });
    cookie = (r.headers.getSetCookie?.() ?? []).find((x) => x.startsWith("s="))?.split(";")[0] ?? cookie;
    return decodeURIComponent(r.headers.get("location") ?? "");
  };
  assert.match(await vote(film.id), /stemt=/, "film");
  assert.match(await vote(reels.id), /stemt=/, "reels, samme mobil");
  assert.match(await vote("00000000-0000-4000-a000-000000000000"), /feil=Ukjent bidrag/);

  // Avsløringen i film lagrer tallene fra salen: én stemme på bidraget
  await cmd("category", { cat: "film" });
  for (let i = 0; i < 20; i++) {
    const v = await cmd("next");
    if (v.error) break;
    if ((await env.sql("SELECT COUNT(*) AS n FROM hall_tallies WHERE category = 'film'"))[0].n > 0) break;
  }
  const tallies = await env.sql("SELECT entry_id, votes FROM hall_tallies WHERE category = 'film' AND votes > 0");
  assert.deepEqual(tallies.map((t) => [t.entry_id, t.votes]), [[film.id, 1]]);
});
