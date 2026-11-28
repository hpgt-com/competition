import { test } from "node:test";
import assert from "node:assert/strict";
import { qrSvg } from "../src/qr.js";

test("QR-koden er en SVG med bare tall og stier", () => {
  const svg = qrSvg("https://konkurranse.hpgt.com/stem?k=123456");
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 (\d+) \1"/);
  assert.match(svg, /<path d="(M\d+ \d+h1v1h-1z)+" fill="#000"\/><\/svg>$/);
  assert.doesNotMatch(svg, /script|<text|onload/i);
});
