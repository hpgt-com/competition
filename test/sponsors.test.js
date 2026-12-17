// Sponsorene (src/sponsors.js): navn fra premiene, opplysningene per sponsor og kontrollen av logofilene
import { test } from "node:test";
import assert from "node:assert/strict";
import { prizeSponsors, sponsorList, sponsorErrors, logoType, MAX_SPONSORS } from "../src/sponsors.js";
import { mergeSettings, validateSettings } from "../src/settings.js";

test("sponsoren hentes fra parentesen bak premien, eller etter «fra»", () => {
  assert.deepEqual(prizeSponsors("Gavekort 1 500 kr (Sponsor A) + Klubbjakke (HPGT)"), ["Sponsor A", "HPGT"]);
  assert.deepEqual(prizeSponsors("Gavekort fra Firma"), ["Firma"]);
  assert.deepEqual(prizeSponsors("Diplom"), []);
  assert.deepEqual(prizeSponsors(""), []);
});

test("sponsorlisten har hver sponsor én gang, med premiene og opplysningene, så sponsorene uten premie", () => {
  const s = mergeSettings({
    prizes: { foto: ["Gavekort (Sponsor A) + Jakke (HPGT)", "Bok (Sponsor A)", ""], film: ["", "", ""], reels: ["Kurs (pgpilot)", "", ""] },
    extraSponsors: ["Lille AS", "HPGT"],
    sponsorInfo: { "Sponsor A": { url: "https://a.no", logo: "11111111-2222-4333-8444-555555555555", white: true } },
  });
  const list = sponsorList(s);
  assert.deepEqual(list.map((x) => x.name), ["Sponsor A", "HPGT", "pgpilot", "Lille AS"]);
  assert.deepEqual(list[0].gave, ["Gavekort · Foto 1. plass", "Bok · Foto 2. plass"]);
  assert.equal(list[0].url, "https://a.no");
  assert.equal(list[0].white, true);
  assert.equal(list[1].white, false, "hvit bakgrunn er av som standard");
  assert.equal(list[3].extra, true);
  assert.equal(list[1].extra, false, "en sponsor med premie regnes ikke som ekstra selv om navnet også står i listen");
  assert.deepEqual(validateSettings(s), []);
});

test("sponsoropplysningene kontrolleres: https-lenke, logo-id og hvit bakgrunn som sann/usann", () => {
  const ok = mergeSettings({});
  assert.deepEqual(sponsorErrors(ok), []);
  assert.ok(sponsorErrors({ ...ok, sponsorInfo: { A: { url: "http://a.no" } } }).length);
  assert.ok(sponsorErrors({ ...ok, sponsorInfo: { A: { url: "javascript:alert(1)" } } }).length);
  assert.ok(sponsorErrors({ ...ok, sponsorInfo: { A: { logo: "../hemmelig" } } }).length);
  assert.ok(sponsorErrors({ ...ok, sponsorInfo: { A: { white: "ja" } } }).length);
  assert.ok(sponsorErrors({ ...ok, extraSponsors: [""] }).length);
  assert.ok(sponsorErrors({ ...ok, extraSponsors: Array.from({ length: MAX_SPONSORS + 1 }, (_, i) => `S${i}`) }).length);
  assert.ok(sponsorErrors({ ...ok, sponsorInfo: [] }).length);
});

test("bare PNG, JPEG og WebP godtas som logo, ut fra de første bytene (ikke SVG)", () => {
  assert.equal(logoType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer), "image/png");
  assert.equal(logoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer), "image/jpeg");
  assert.equal(logoType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ").buffer), "image/webp");
  assert.equal(logoType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').buffer), null);
  assert.equal(logoType(new Uint8Array([]).buffer), null);
});

test("innstillinger med en gammel liste i stedet for et objekt (og omvendt) blir standardverdiene", () => {
  const s = mergeSettings({ extraSponsors: "Firma", sponsorInfo: ["x"] });
  assert.deepEqual(s.extraSponsors, []);
  assert.deepEqual(s.sponsorInfo, {});
});

test("jurygruppene på takkeskjermen får logo og hvit bakgrunn fra innstillingene", async () => {
  const { juryList } = await import("../src/sponsors.js");
  const s = mergeSettings({ juryInfo: { g1: { logo: "11111111-2222-4333-8444-555555555555", white: true } } });
  assert.deepEqual(juryList([{ id: "g1", name: "Fotojuryen" }, { id: "g2", name: "Filmjuryen" }], s), [
    { name: "Fotojuryen", logo: "11111111-2222-4333-8444-555555555555", white: true },
    { name: "Filmjuryen", logo: "", white: false },
  ]);
  assert.deepEqual(validateSettings(s), []);
  assert.ok(sponsorErrors({ ...s, juryInfo: { g1: { logo: "x" } } }).length);
});

test("kåringen vises som «i november eller desember 2027» til arrangøren tømmer feltet, så vises datoen", async () => {
  const { eventWhen } = await import("../src/settings.js");
  const s = mergeSettings({ year: 2027, eventDate: "2027-11-27" });
  assert.equal(eventWhen(s), "i november eller desember 2027");
  assert.equal(eventWhen(s, { prep: false }), "november eller desember 2027");
  assert.equal(eventWhen({ ...s, eventText: "" }), "27. november 2027");
  assert.ok(validateSettings({ ...s, eventText: "<b>" }).length);
});
