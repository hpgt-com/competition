// Turnstile-sjekken: nøkkelen for lasttest (LOAD_TEST_TOKEN) godtas bare i testmiljøet
import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyTurnstile } from "../src/worker/auth.js";

const token = "a".repeat(40);
const req = new Request("https://konkurranse-test.hpgt.com/stem", { method: "POST" });

test("nøkkelen for lasttest godtas bare når ENVIRONMENT er staging", async () => {
  assert.equal(await verifyTurnstile({ ENVIRONMENT: "staging", LOAD_TEST_TOKEN: token }, req, token, "vote"), true);
  assert.equal(await verifyTurnstile({ ENVIRONMENT: "production", LOAD_TEST_TOKEN: token }, req, token, "vote"), false, "aldri i drift");
  assert.equal(await verifyTurnstile({ ENVIRONMENT: "staging", LOAD_TEST_TOKEN: "kort" }, req, "kort", "vote"), false, "for kort nøkkel");
  assert.equal(await verifyTurnstile({ ENVIRONMENT: "staging" }, req, token, "vote"), false, "uten secret");
  assert.equal(await verifyTurnstile({ ENVIRONMENT: "staging", LOAD_TEST_TOKEN: token }, req, `${token}x`, "vote"), false, "feil nøkkel");
});
