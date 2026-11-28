// Kontrollene i bygget (scripts/lib/checks.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkHtml, checkScript, checkSecurityTxt } from "../scripts/lib/checks.mjs";

const page = (body, lang = "nb") =>
  `<!doctype html><html lang="${lang}"><head><meta name="viewport" content="width=device-width"><title>T</title></head><body>${body}</body></html>`;

test("en ren side gir ingen feil", () => {
  assert.deepEqual(checkHtml("a.html", page('<script src="/assets/a.js" defer></script>')), []);
});

for (const [what, body] of [
  ["innebygd skript", "<script>alert(1)</script>"],
  ["skript med src og innhold", '<script src="/a.js">alert(1)</script>'],
  ["innebygd skript med mellomrom i slutttaggen", "<script>alert(1)</script >"],
  ["innebygd skript med store bokstaver", "<SCRIPT>alert(1)</SCRIPT>"],
  ["innebygd skript uten slutttagg", "<script>alert(1)"],
  ["<style>", "<style>p{}</style>"],
  ["style-attributt", '<p style="color:red">x</p>'],
  ["hendelsesattributt", '<button onclick="x()">x</button>'],
  ["javascript:-adresse", '<a href="javascript:void(0)">x</a>'],
]) {
  test(`HTML stopper ${what}`, () => assert.equal(checkHtml("a.html", page(body)).length, 1));
}

test("HTML krever lang=nb, viewport og tittel", () => {
  assert.equal(checkHtml("a.html", page("", "en")).length, 1);
  assert.equal(checkHtml("a.html", "<html lang=\"nb\"><body></body></html>").length, 2);
});

for (const line of ['el.innerHTML = "x"', "el.outerHTML=s", 'el.insertAdjacentHTML("beforeend", s)', "document.write(s)", "eval(s)", 'new Function("x")']) {
  test(`skript stopper ${line}`, () => assert.equal(checkScript("a.js", line).length, 1));
}

test("skript tillater textContent og kommentarer om innerHTML", () => {
  assert.deepEqual(checkScript("a.js", "el.textContent = s;\n// aldri innerHTML = s"), []);
});

test("security.txt", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const ok = "Contact: mailto:a@b\nExpires: 2027-06-01T00:00:00.000Z\nCanonical: https://x/.well-known/security.txt\n";
  assert.deepEqual(checkSecurityTxt(ok, now), []);
  assert.equal(checkSecurityTxt(ok.replace("2027-06", "2026-06"), now).length, 1, "passert");
  assert.equal(checkSecurityTxt(ok.replace("2027-06", "2028-06"), now).length, 1, "over ett år");
  assert.equal(checkSecurityTxt("Expires: 2027-06-01T00:00:00Z\n", now).length, 2, "Contact og Canonical mangler");
});
