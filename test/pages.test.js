// Reglene og personvernerklæringen (src/pages/): innhold etter innstillingene, escaping og kontrollene i bygget
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, mergeSettings } from "../src/settings.js";
import { renderRules } from "../src/pages/rules.js";
import { renderPrivacy } from "../src/pages/privacy.js";
import { page, html, escapeHtml } from "../src/pages/html.js";
import { checkHtml } from "../scripts/lib/checks.mjs";

const text = (safe) => String(safe).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("html`` escaper verdier, men ikke nestet html``", () => {
  assert.equal(String(html`<p>${"<b>&"}</p>`), "<p>&lt;b&gt;&amp;</p>");
  assert.equal(String(html`<p>${html`<b>x</b>`}</p>`), "<p><b>x</b></p>");
  assert.equal(String(html`${["<a>", html`<i></i>`]}`), "&lt;a&gt;<i></i>");
  assert.equal(escapeHtml(`"'`), "&quot;&#39;");
});

test("reglene med standardinnstillingene", () => {
  const t = text(renderRules(DEFAULT_SETTINGS));
  assert.match(t, /Regler for Foto- og videokonkurransen 2027/);
  assert.match(t, /innen 15\. oktober 2027 kl\. 18:00/);
  assert.match(t, /Tema: «Lys»/);
  assert.match(t, /jury ×6, salen ×3, internett ×1\. Maks er 72 \+ 36 \+ 12 = 120/);
  assert.match(t, /Internett: åpent for alle fra 22\. oktober 2027 til 20\. november 2027 kl\. 23:59/);
  assert.match(t, /Juryen er ikke satt opp ennå/);
  assert.match(t, /Premiene blir kunngjort senere/);
  assert.match(t, /Videofiler kan være opptil 4,0 GB og bilder opptil 50 MB/);
});

test("uten internettstemming nevnes den ikke", () => {
  const t = text(renderRules(mergeSettings({ wN: 0 })));
  assert.doesNotMatch(t, /Internett:/);
  assert.match(t, /jury ×6, salen ×4\. Maks er 72 \+ 48 = 120/);
});

test("modusene har hver sin forklaring", () => {
  assert.match(text(renderRules(mergeSettings({ mode: "hybrid" }))), /beste bidrag får 12 og svakeste 0/);
  assert.match(text(renderRules(mergeSettings({ mode: "prop" }))), /12 × eget resultat ÷ beste resultat/);
});

test("jurygrupper og premier vises i tabeller, og tekst escapes", () => {
  const groups = [{ name: "Fotoklubben <b>", share: { foto: 75, film: 50, reels: 0 } }, { name: "Avisa", share: { foto: 25, film: 50, reels: 100 } }];
  const out = String(renderRules(mergeSettings({ prizes: { foto: ["Gavekort & krus", "", ""] } }), groups));
  assert.match(out, /Fotoklubben &lt;b&gt;/);
  assert.match(out, /Gavekort &amp; krus/);
  assert.match(text(out), /Fotoklubben &lt;b&gt; 75 % 50 % 0 %/);
  assert.doesNotMatch(out, /Fotoklubben <b>/, "navnet escapes");
});

test("personvernerklæringen har slettedatoen og kontakten", () => {
  const t = text(renderPrivacy(mergeSettings({ contact: "leder@hpgt.com" })));
  assert.match(t, /slettes 90 dager etter kåringen 27\. november 2027, det vil si 25\. februar 2028/);
  assert.match(t, /Kontakt leder@hpgt\.com\./);
  assert.match(t, /IP-adresser lagres ikke/);
  assert.match(text(renderPrivacy(DEFAULT_SETTINGS)), /Kontakt klubben\./);
});

test("sidene består kontrollene i bygget", () => {
  for (const body of [renderRules(DEFAULT_SETTINGS), renderPrivacy(DEFAULT_SETTINGS)]) {
    assert.deepEqual(checkHtml("side", page({ title: "T", body, path: "/regler" })), []);
  }
  assert.match(page({ title: "T", body: "", path: "/regler" }), /<a href="\/regler" aria-current="page">/);
});

test("«Nullstill kåringen» vises bare når testmiljøet ber om det", async () => {
  const { renderControl } = await import("../src/pages/show.js");
  assert.doesNotMatch(String(renderControl()), /cResetTest/);
  assert.match(String(renderControl({ testReset: true })), /id="cResetTest">Nullstill kåringen</);
});

test("admin ser fremdriften til juryen, men ikke poeng eller begrunnelser", async () => {
  const { renderAdminJury } = await import("../src/pages/admin.js");
  const group = { id: "g1", name: "Fotoklubben", email: "jury@example.com", members: ["Anne"], share: { foto: 100, film: 0, reels: 0 }, deliveredAt: null };
  const progress = { g1: [{ category: "foto", entries: [{ id: "e1", title: "Nordlys", status: "done" }, { id: "e2", title: "<Midnattsol>", status: "inhabil" }, { id: "e3", title: "Fjell", status: "missing" }] }] };
  const activity = { g1: { invitedAt: "2027-10-22T08:00:00Z", savedAt: "2027-10-25T18:40:00Z", loginAt: null, remindedAt: null } };
  const info = { settings: DEFAULT_SETTINGS, nav: {} };
  const out = String(renderAdminJury({ groups: [group], missing: { g1: 1 }, progress, activity, totals: {}, info }));
  const t = text(out);
  assert.match(t, /Fremdrift: Foto 2\/3/);
  assert.match(t, /Nordlys Foto Vurdert/);
  assert.match(t, /&lt;Midnattsol&gt; Foto Inhabil/);
  assert.match(t, /Fjell Foto Mangler/);
  assert.match(t, /Invitasjon: 22\.10\. kl\. 10:00/);
  assert.match(t, /Sist lagret: 25\.10\. kl\. 20:40/);
  assert.match(out, /action="\/admin\/jury\/g1\/paaminn"/);
  assert.doesNotMatch(String(renderAdminJury({ groups: [group], missing: { g1: 1 }, progress, activity, closed: true, totals: {}, info })), /paaminn/, "ingen påminnelse etter at perioden har stengt");
});

test("«Brukere og tilgang»: bare eierne får skjemaet, og adressene escapes", async () => {
  const { renderAdminAccess } = await import("../src/pages/arr.js");
  const data = { groups: [], owners: ["eier@example.com"], admins: [{ email: "<ola>@example.com", added_at: "2026-12-05T10:00:00Z", added_by: "eier@example.com", areas: ["bidrag"] }], candidates: [{ email: "kari@example.com", name: "Kari" }] };
  const asOwner = String(renderAdminAccess({ ...data, me: { role: "owner" } }));
  assert.match(asOwner, /id="aAddAdmin"/);
  assert.match(asOwner, /<option value="kari@example.com">Kari \(kari@example.com\)<\/option>/);
  assert.match(asOwner, /&lt;ola&gt;@example.com/);
  assert.match(asOwner, /action="\/admin\/tilgang\/fjern"/);
  const asAdmin = String(renderAdminAccess({ ...data, me: { role: "admin" } }));
  assert.doesNotMatch(asAdmin, /aAddAdmin|\/admin\/tilgang\/fjern/);
  assert.match(text(asAdmin), /Du er administrator/);
});

test("«Brukere og tilgang»: eierne ser delene med ferdige oppsett og beskrivelser, administratorene bare beskrivelsen", async () => {
  const { renderAdminAccess } = await import("../src/pages/arr.js");
  const data = { groups: [], owners: ["eier@example.com"], admins: [{ email: "leder@example.com", added_at: "2026-12-17T10:00:00Z", added_by: "eier@example.com", areas: ["bidrag"] }], candidates: [] };
  const asOwner = String(renderAdminAccess({ ...data, me: { role: "owner" } }));
  assert.match(asOwner, /action="\/admin\/tilgang\/deler"/);
  assert.match(asOwner, /name="preset" value="Godkjenner" aria-pressed="true"/);
  assert.match(asOwner, /role="tooltip"[^>]*>Ser bidragene og godkjenner/);
  assert.match(asOwner, /name="areas" value="bidrag" checked/);
  assert.doesNotMatch(asOwner, /name="areas" value="jury" checked/);
  const asAdmin = String(renderAdminAccess({ ...data, me: { role: "admin" } }));
  assert.doesNotMatch(asAdmin, /tilgang\/deler/);
  assert.match(text(asAdmin), /Ser bidragene og godkjenner/);
});

test("menyen og «Mer» viser bare delene av admin personen har tilgang til", async () => {
  const { arrNav, renderMore } = await import("../src/pages/arr.js");
  const nav = String(arrNav("/admin/bidrag", { areas: ["bidrag"] }));
  assert.match(nav, /href="\/admin\/bidrag"/);
  for (const p of ["/admin\"", "/admin/jury", "/kontroll", "/admin/publiser", "/admin/mer"]) assert.doesNotMatch(nav, new RegExp(`class="it" href="${p}`));
  const more = String(renderMore(["data"]));
  assert.match(more, /\/admin\/logg/);
  assert.doesNotMatch(more, /\/admin\/innstillinger|\/admin\/tilgang/);
});

test("reglene viser lengden på reels fra innstillingene", () => {
  assert.match(text(renderRules(DEFAULT_SETTINGS)), /Reel, 9:16, 15–45 sekunder/);
  assert.match(text(renderRules(mergeSettings({ reelsMaxSec: 30 }))), /Reel, 9:16, 15–30 sekunder/);
});

test("kontaktene: kompakt tabell med status og haker, filter, skjema bare for den som endres, og verdier escapes", async () => {
  const { renderAdminContacts } = await import("../src/pages/admin.js");
  const c = { id: "11111111-1111-1111-1111-111111111111", kind: "sponsor", status: "sendt", name: "<Termikk>", person: "", email: "post@example.com", note: "a\"b", sent_at: "2026-12-16T16:00:00Z", replied_at: null, updated_at: "2026-12-16T16:00:00Z", updated_by: "eier@example.com" };
  const j = { ...c, id: "22222222-2222-2222-2222-222222222222", kind: "jury", status: "ja", name: "Fotoklubben", replied_at: "2026-12-17T10:00:00Z", note: "" };
  const info = { settings: DEFAULT_SETTINGS, nav: {} };
  const vis = (o) => text(String(o).replace(/<span class="sr">.*?<\/span>/g, ""));
  const out = String(renderAdminContacts({ contacts: [c, j] }, info));
  assert.match(vis(out), /&lt;Termikk&gt; post@example\.com a&quot;b Sponsor Venter på svar ✓ 16\.12\. Ja Nei ○ ○ ○ Endre/);
  assert.match(vis(out), /Fotoklubben post@example\.com Jury Ja ✓ 16\.12\. ✓ Ja 17\.12\. Nei ○ – – Endre/);
  assert.match(out, /aria-pressed="true" title="[^"]+"><span aria-hidden="true">✓ <span class="d">16\.12\.<\/span><\/span><span class="sr">Spurt: &lt;Termikk&gt;, 16\.12\.<\/span>/);
  assert.match(out, /<input type="hidden" name="step" value="logo"><input type="hidden" name="on" value="1">/);
  assert.match(text(out), /Sponsorer: 0 har sagt ja · logo fra 0 · 0 premier mottatt · 1 venter på svar/);
  assert.doesNotMatch(out, /<textarea[^>]*name="note"[^>]*>a/, "skjemaet vises bare når en kontakt endres");
  assert.match(out, /id="aAddContact"/);
  // Filter: bare sponsorer, bare ja
  assert.doesNotMatch(String(renderAdminContacts({ contacts: [c, j], filter: { type: "sponsor" } }, info)), /Fotoklubben<\/b>/);
  const ja = String(renderAdminContacts({ contacts: [c, j], filter: { vis: "ja" } }, info));
  assert.match(ja, /Fotoklubben<\/b>/);
  assert.doesNotMatch(ja, /&lt;Termikk&gt;<\/b>/);
  assert.match(ja, /href="\/admin\/kontakter\?vis=ja&amp;endre=22222222-2222-2222-2222-222222222222#endre"/);
  assert.match(ja, /action="\/admin\/kontakter\/22222222-2222-2222-2222-222222222222\/hake\?vis=ja"/, "hakene beholder filteret");
  // Endre: skjemaet for den ene kontakten, med slett
  const ed = String(renderAdminContacts({ contacts: [c, j], edit: c.id }, info));
  assert.match(ed, /<textarea[^>]*>a&quot;b<\/textarea>/);
  assert.match(ed, /action="\/admin\/kontakter\/11111111-1111-1111-1111-111111111111\/slett"/);
  assert.match(ed, /name="offer" value=""/);
});

test("kontaktene: ja øverst, sortering på kolonnene, bidraget vises, og nei i en egen sammenfoldet liste", async () => {
  const { renderAdminContacts } = await import("../src/pages/admin.js");
  const base = { kind: "sponsor", person: "", email: "", note: "", offer: "", sent_at: null, replied_at: null, updated_at: "2026-12-16T16:00:00Z", updated_by: "eier@example.com" };
  const k = (id, name, status, extra = {}) => ({ ...base, id: `${id}`.repeat(8) + "-1111-1111-1111-111111111111", name, status, ...extra });
  const cs = [k("1", "Artlist", "nei"), k("2", "Bark", "planlagt"), k("3", "Syride", "ja", { offer: "3 sekker <og> bøker", sent_at: "2026-12-16T10:00:00Z" }), k("4", "Fjellsport", "sendt", { sent_at: "2026-12-17T10:00:00Z" }), k("5", "pgpilot", "ja"), k("6", "VPG", "ingen")];
  const info = { settings: DEFAULT_SETTINGS, nav: {} };
  const names = (html) => [...html.matchAll(/<td class="cwho"><b>([^<]+)<\/b>/g)].map((m) => m[1]);
  const out = String(renderAdminContacts({ contacts: cs }, info));
  const [main, no] = out.split('<details class="cno"');
  assert.deepEqual(names(main), ["pgpilot", "Syride", "Fjellsport", "Bark"], "ja øverst, så venter, så ikke spurt");
  assert.deepEqual(names(no), ["VPG", "Artlist"], "ikke svart og nei står for seg");
  assert.match(no, /^><summary>Sagt nei eller ikke svart \(2\)<\/summary>/, "sammenfoldet");
  assert.match(out, /<span class="offer"><span class="ol">Bidrar med:<\/span> 3 sekker &lt;og&gt; bøker<\/span>/);
  assert.match(out, /<th scope="col" aria-sort="ascending"><a class="srt on" href="\/admin\/kontakter">Status/);
  // Filteret «Nei» viser dem i tabellen
  assert.deepEqual(names(String(renderAdminContacts({ contacts: cs, filter: { vis: "nei" } }, info))), ["VPG", "Artlist"]);
  // Sortert på navn og på spurt (nyeste først), og sorteringen følger med i lenkene
  assert.deepEqual(names(String(renderAdminContacts({ contacts: cs, filter: { sort: "navn" } }, info)).split('<details class="cno"')[0]), ["Bark", "Fjellsport", "pgpilot", "Syride"]);
  const spurt = String(renderAdminContacts({ contacts: cs, filter: { sort: "spurt", type: "sponsor" } }, info));
  assert.deepEqual(names(spurt.split('<details class="cno"')[0]), ["Fjellsport", "Syride", "Bark", "pgpilot"]);
  assert.match(spurt, /action="\/admin\/kontakter\/3{8}-1111-1111-1111-111111111111\/hake\?type=sponsor&amp;sort=spurt"/);
  assert.match(spurt, /aria-sort="descending"><a class="srt on" href="\/admin\/kontakter\?type=sponsor&amp;sort=spurt">Spurt/);
  assert.doesNotMatch(String(renderAdminContacts({ contacts: cs, filter: { sort: "toString" } }, info)), /aria-sort="[a-z]+"><a class="srt on" href="[^"]*toString/);
});

test("forsiden følger fasen, premiene og sponsorene i innstillingene (beslutning 0009)", async () => {
  const { renderHome, homePhase, prizeParts } = await import("../src/pages/home.js");
  const { osloToUtc } = await import("../src/time.js");
  const s = mergeSettings({ prizes: { foto: ["Gavekort 1 500 kr (Sponsor A) + Klubbjakke (HPGT)", "", ""] }, sponsors: "Firma, <Klubb>" });
  assert.equal(homePhase(s, osloToUtc("2027-10-01T12:00")), 0);
  assert.equal(homePhase(s, osloToUtc("2027-11-01T12:00")), 1);
  assert.equal(homePhase(s, osloToUtc("2027-11-27T20:00")), 2);
  assert.equal(homePhase(s, osloToUtc("2027-12-01T12:00")), 3);
  assert.deepEqual(prizeParts(s.prizes.foto[0]), ["Gavekort 1 500 kr (Sponsor A)", "Klubbjakke (HPGT)"]);
  const out = String(renderHome(s, osloToUtc("2027-11-01T12:00")));
  const t = text(out);
  assert.match(t, /Juryen vurderer, og nettstemmingen er åpen/);
  assert.match(t, /Klubbjakke \(HPGT\)/);
  assert.match(t, /Juryen kan ikke delta/);
  assert.ok(!/style="/.test(out), "ingen style-attributter (CSP)");
  assert.doesNotMatch(text(renderHome(DEFAULT_SETTINGS, osloToUtc("2027-10-01T12:00"))), /Premier|Sponsorer/);
});

test("forsiden viser ikke sponsorlisten: sponsorene står ved premiene og på storskjermen", async () => {
  const { renderHome } = await import("../src/pages/home.js");
  const { osloToUtc } = await import("../src/time.js");
  const s = mergeSettings({ sponsors: "Firma https://firma.no", extraSponsors: ["Lille AS"] });
  const out = String(renderHome(s, osloToUtc("2027-10-01T12:00")));
  assert.doesNotMatch(out, /hSponsor|Firma|Lille AS/);
});

test("reglene sier at styret og sponsorene kan delta, men ikke juryen", () => {
  assert.match(text(renderRules(DEFAULT_SETTINGS)), /Styret, arrangørene og sponsorene kan delta\. Juryen kan ikke delta\./);
});

test("Mine bidrag viser plassen og juryens begrunnelse etter kåringen", async () => {
  const { renderMine } = await import("../src/pages/participant.js");
  const e = { id: "11111111-1111-1111-1111-111111111111", category: "foto", title: "Nordlys", status: "approved", file_name: "n.jpg", file_size: 1000 };
  const out = text(renderMine(DEFAULT_SETTINGS, { name: "Kari", email: "k@example.com" }, [e], { closed: true, feedback: { [e.id]: { place: 2, of: 8, total: 93.5, reasons: [{ group: "Fotojury", text: "Sterk <komposisjon>" }] } } }));
  assert.match(out, /2\. plass av 8 · 93,5 poeng/);
  assert.match(out, /Fotojury: «Sterk &lt;komposisjon&gt;»/);
  assert.doesNotMatch(text(renderMine(DEFAULT_SETTINGS, { name: "Kari", email: "k@example.com" }, [e], { closed: true })), /plass av/);
});

test("testløypen vises bare når siden lages for testmiljøet", () => {
  assert.match(page({ title: "x", body: html`<p></p>`, tour: true }), /<details class="tour" id="tour"><summary><span class="tsum"><b>Testløype · 12 steg<\/b><small>1\. Send inn et bidrag som deltaker<\/small>/);
  assert.doesNotMatch(page({ title: "x", body: html`<p></p>` }), /Testløype/);
});

test("premiene skrives én per linje, med sponsoren etter en skråstrek eller i parentes", async () => {
  const { prizeFromLines, prizesFromForm, renderAdminPrizes } = await import("../src/pages/admin.js");
  assert.equal(prizeFromLines("Gavekort 1 500 kr / Sponsor A\nKlubbjakke (HPGT)\n\n"), "Gavekort 1 500 kr (Sponsor A) + Klubbjakke (HPGT)");
  assert.equal(prizeFromLines("  "), "");
  assert.equal(prizeFromLines("A + B"), "A + B", "den gamle måten med + virker fortsatt");
  const form = new FormData();
  form.set("prize_foto_0", "Gavekort / Sponsor A");
  const next = prizesFromForm(form, mergeSettings({ year: 2027 }));
  assert.deepEqual(next.prizes.foto, ["Gavekort (Sponsor A)", "", ""]);
  assert.equal(next.sponsors, "", "den gamle sponsorlisten brukes ikke lenger");
  assert.equal(next.year, 2027, "resten av innstillingene står");
  const out = String(renderAdminPrizes({ settings: mergeSettings({ prizes: { foto: ["A (S) + <B>", "", ""] } }), info: null }));
  assert.ok(out.includes(">A / S\n&lt;B&gt;</textarea>"), "én premie per linje med sponsoren etter skråstrek, og teksten escapes");
});
