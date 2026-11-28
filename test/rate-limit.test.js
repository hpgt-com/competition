import { test } from "node:test";
import assert from "node:assert/strict";
import { RateLimiter } from "../src/worker/rate-limit.js";

test("slipper gjennom til grensen og nullstiller etter vinduet", () => {
  let t = 0;
  const l = new RateLimiter({ limit: 2, windowMs: 1000, now: () => t });
  assert.equal(l.allow("a"), true);
  assert.equal(l.allow("a"), true);
  assert.equal(l.allow("a"), false);
  assert.equal(l.allow("b"), true, "egen teller per nøkkel");
  t = 1000;
  assert.equal(l.allow("a"), true);
});

test("minnet har tak", () => {
  let t = 0;
  const l = new RateLimiter({ limit: 1, windowMs: 1000, maxKeys: 3, now: () => t });
  for (const k of ["a", "b", "c", "d", "e"]) l.allow(k);
  assert.ok(l.buckets.size <= 3);
  // Nå: d og e. Etter vinduet fylles minnet igjen, og de utløpte fjernes når taket nås.
  t = 2000;
  l.allow("f");
  l.allow("g");
  assert.deepEqual([...l.buckets.keys()], ["f", "g"], "utløpte tellere fjernes");
});
