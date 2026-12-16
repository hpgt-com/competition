// Sammenligner hver visning i appen med samme visning i reference/prototype.html, med eksempeldataene fra prototypen
// i begge (scripts/lib/sample.mjs). Skjermbilder i bredde 400 og 1280, lyst og mørkt tema, sammenlignet med
// pixelmatch. Avviket er andelen piksler som er forskjellige, av det største av de to bildene.
//
//   npm run test:visual                  alle visningene, stopper med feilkode hvis noen er over grensen
//   npm run test:visual -- stem jury     bare disse visningene
//   VISUAL_MAX=1 (prosent, standard 1)
//
// Bildene og rapporten skrives til test/visual/out/ (ikke i git). Det som skjules i begge, og hvorfor, står i HIDE.
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { setup, loginAs } from "../e2e/helpers.mjs";
import { sampleData } from "../../scripts/lib/sample.mjs";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../..", import.meta.url));
const out = join(root, "test", "visual", "out");
const MAX = Number(process.env.VISUAL_MAX ?? 1);
const NOW = new Date("2027-11-27T20:30:00+01:00"); // kåringskvelden, som tilstanden i eksempeldataene

// Før fristen, for skjemaet til deltakeren (prototypen skjuler det etter fristen, som appen)
const BEFORE_DEADLINE = new Date("2027-10-01T12:00:00+02:00");
const PARTICIPANT = { email: "kari@example.com", name: "Kari Testesen" };

// Visningene: id-en er fanen i prototypen (#id), app er adressen i appen, as er hvem som er logget inn. name skiller
// flere tilstander av samme visning, now er klokken (ellers kåringskvelden), og proto setter tilstanden i prototypen.
// pub: siden har den lilla bakgrunnen for publikum og deltakerne (body.pub i design.css, beslutning 0009). Prototypen
// får samme stilark og klasse før skjermbildet, så elementene og klassene sammenlignes fortsatt.
export const VIEWS = [
  { id: "stem", app: "/stem", pub: true },
  { id: "nett", app: "/stem-nett", pub: true },
  // Avvik på tavla: når juryene gir poeng gruppe for gruppe, har appen én kolonne per jurygruppe (maks 3) med navnet over
  // og gruppen som gir poeng markert, der prototypen legger poengene sammen i én Jury-kolonne. Arrangøren ville se hvem
  // som ga hvilke poeng. I bildet her vises begrunnelsen over tavla, så kolonnene er ikke med. Testen i
  // test/show.test.js sjekker at summen av kolonnene er juryens poeng i prototypen, steg for steg.
  { id: "skjerm", app: "/skjerm", as: "admin" },
  { id: "jury", app: "/jury", as: "jury", pub: true },
  { id: "kontroll", app: "/kontroll", as: "admin" },
  { id: "fjern", app: "/fjernkontroll", as: "admin", pub: true },
  { id: "deltaker", app: "/delta", pub: true },
  {
    id: "deltaker",
    name: "deltaker-innlogget",
    app: "/mine",
    as: "participant",
    pub: true,
    now: BEFORE_DEADLINE,
    // Prototypen logges inn med skjemaet sitt («Fortsett med Google» er simulert der)
    proto: async (page, { name, email }) => {
      await page.fill("#dName", name);
      await page.fill("#dEmail", email);
      await page.click("#dGoogle");
      await page.locator("#dMain").waitFor();
    },
  },
  // Oversikten for arrangøren (#admin i prototypen). De andre sidene i Admin har innhold som bare finnes i appen
  // (Access, Google, GitHub), og sammenlignes ikke. Menyen til venstre er med i bildet.
  { id: "admin", app: "/admin", as: "admin" },
  { id: "regler", app: "/regler", pub: true },
  { id: "personvern", app: "/personvern", pub: true },
];
const WIDTHS = [400, 1280];
const THEMES = ["light", "dark"];

// Skjules i begge før skjermbildet:
//  - .nav i prototypen er fanene mellom visningene (finnes bare i prototypen). Menyen og bunnteksten i appen er
//    navigasjonen mellom sidene, og sammenlignes ikke med fanene.
//  - Storskjermen fyller vinduet i begge, som i appen der den står uten meny (screen.css). Prototypen trekker fra
//    høyden på fanene, som er skjult her.
//  - Bevegelse slås av, så bildet ikke avhenger av når det tas.
// Velgerne gjelder inne i visningen (#v-id), i både appen og prototypen.
// Tekst som er bestemt for appen etter prototypen (beslutninger og vedtatte tekster), og ikke er design. Testen kopierer
// tekstnodene fra appen inn i prototypen før skjermbildet, men bare der oppbyggingen er den samme (samme elementer i
// samme rekkefølge). Er oppbyggingen ulik, blir teksten stående, og avviket vises.
export const TEXT_FROM_APP = {
  kontroll: [
    ["#cReady", "Storskjermen melder hvor mange filer den har lastet ned (prototypen teller filer i nettleseren)"],
    ["#cMsg", "Status fra appen"],
    [".panel:first-child .n", "Merknaden om simuleringen i prototypen er byttet med det som gjelder i appen"],
    [".grid2 + .grid2 .panel:first-child .n", "Hvordan filene lastes ned i appen"],
    [".panel:has(#cPrizes) .n", "Premiene står under Admin → Innstillinger i appen"],
  ],
  jury: [
    [".brand", "Juryen åpner siden med innlogging, ikke en jurylenke med passord (beslutning 0005)"],
    ["#jInfo", "Poengene er låst fordi gruppen har levert, som juryen ser i appen"],
  ],
  fjern: [
    ["#rStat", "Koden for salen lages tilfeldig, og antall tilkoblede er ekte (prototypen simulerer 51)"],
    [".n", "Merknaden om prototypen er byttet med hvordan det virker"],
  ],
  deltaker: [
    ["#dLogin .stat", "Fristen står i teksten, og prototypens merknad om simulert innlogging er tatt bort"],
    ["#dLogin .acts", "Innlogging med lenke på e-post, ikke passord (beslutning 0002 og 0006)"],
  ],
  "deltaker-innlogget": [
    ["#dHello", "Appen lagrer ikke om deltakeren logget inn med Google eller lenke på e-post, så det står ikke i statusen"],
    ["fieldset[data-dsec=reels] > p.stat", "Maks lengde på reels er en innstilling (reelsMaxSec, standard 45 sekunder, prototypen har 90), fordi reelsene vises i salen"],
  ],
  admin: [
    ["#oSteps", "Datoene og fasen regnes ut fra innstillingene og kåringen i appen"],
    ["#oTodo", "Det som venter, regnes ut fra dataene i appen (kategorien kåringen står i, jurygruppene og premiene)"],
    ["#oTiles", "Antallene regnes ut fra bidragene og jurygruppene i appen"],
    ["#aPhase", "Fasen regnes ut på samme måte som i prototypen, fra dataene i appen"],
  ],
  regler: [
    [".brand", "Offentlig side: klubben, ikke «Genereres fra innstillingene i Admin»"],
    ["#rgBody", "Tekster endret etter vedtak: «arrangøren» i stedet for «styret», og lenke til personvernerklæringen"],
  ],
  personvern: [
    [".brand", "Offentlig side: klubben, ikke «Genereres fra innstillingene i Admin»"],
    [".lead", "Erklæringen er vedtatt, ikke et utkast"],
  ],
};

// Elementer som bare finnes i prototypen eller bare i appen, og hvorfor. De skjules før skjermbildet.
export const PROTOTYPE_ONLY = {
  skjerm: [[".ovnote", "Merknaden om plassholderbildet: prototypen har ikke bildene, appen viser filen som er sendt inn"]],
  kontroll: [
    ["#cSimW, #cSim", "Simulering finnes bare i prototypen"],
    ["#cReset", "«Start avsløringen på nytt» ville åpnet stemmene og poengene igjen etter at de er låst (AGENTS.md)"],
  ],
  jury: [["#jGroups", "Prototypen lar deg bytte jurygruppe. I appen åpner juryen sin egen gruppe etter innloggingen."]],
};
export const APP_ONLY = {
  kontroll: [
    ["#cTestReset", "«Nullstill kåringen» finnes bare i testmiljøet, for å kjøre generalprøven flere ganger"],
    ["#cInclude", "Hvilke kategorier som er med i kåringen: prototypen kjører alltid alle tre, og Neste går ikke videre til neste kategori"],
  ],
  "deltaker-innlogget": [["noscript", "Melding uten JavaScript (opplastingen i deler trenger det)"]],
  jury: [["#jBody>form.acts", "Logg ut: juryen logger inn med Google eller lenke på e-post, ikke med jurylenke og passord"]],
};

// Innhold der appen har flere avsnitt enn prototypen. Hele innholdet (samme elementer og klasser som i prototypen)
// kopieres inn i prototypen, så stilene sammenlignes med samme tekst.
export const HTML_FROM_APP = {
  kontroll: [["#cStat", "Antall tilkoblede er ekte (prototypen simulerer 51 og skriver «0 ekte, 51 simulert»), og koden for salen lages tilfeldig"]],
  jury: [["#jBanner", "Merknaden om prototypen er byttet med gruppen som er åpnet (med navnet i fet skrift, som når prototypen åpnes med jurylenken)"]],
  personvern: [["#pvBody", "Erklæringen er utvidet etter vedtak: informasjonskapsler, Google, Resend, «Meld fra», ingen IP-adresser"]],
};

// Tekstnodene i et element med stien dit (elementnavn og nummer), så de kan kopieres der oppbyggingen er lik
const readTexts = (sel) => {
  const root = document.querySelector(sel);
  if (!root) return null;
  const out = [];
  // Stien teller bare elementer og tekst som ikke er blank, så mellomrom i kildekoden ikke forskyver den
  const walk = (el, path) => {
    let e = 0;
    let t = 0;
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent.trim()) out.push([`${path}/#${t++}`, n.textContent.replace(/\s+/g, " ")]);
      else if (n.nodeType === 1) walk(n, `${path}/${n.nodeName}${e++}`);
    }
  };
  walk(root, "");
  return out;
};
const writeTexts = ([sel, texts]) => {
  const root = document.querySelector(sel);
  if (!root || !texts) return 0;
  const map = new Map(texts);
  let n = 0;
  const walk = (el, path) => {
    let e = 0;
    let t = 0;
    for (const node of el.childNodes) {
      if (node.nodeType === 3 && node.textContent.trim()) {
        const p = `${path}/#${t++}`;
        if (map.has(p)) {
          const lead = /^\s/.test(node.textContent) ? " " : "";
          const trail = /\s$/.test(node.textContent) ? " " : "";
          node.textContent = lead + map.get(p).trim() + trail;
          n++;
        }
      } else if (node.nodeType === 1) walk(node, `${path}/${node.nodeName}${e++}`);
    }
  };
  walk(root, "");
  return n;
};

const HIDE = `.nav,.site-header,.site-footer,.skip{display:none!important}
#v-skjerm .screen{min-height:100vh!important}
*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}`;

const fonts = {
  "Barlow:400": "@fontsource/barlow/files/barlow-latin-400-normal.woff2",
  "Barlow:500": "@fontsource/barlow/files/barlow-latin-500-normal.woff2",
  "Barlow:600": "@fontsource/barlow/files/barlow-latin-600-normal.woff2",
  "Barlow:700": "@fontsource/barlow/files/barlow-latin-700-normal.woff2",
  "Barlow Condensed:600": "@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2",
  "Barlow Condensed:700": "@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2",
  "Barlow Condensed:800": "@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2",
};
// Prototypen henter skriftene fra Google og QR-koden fra jsDelivr. Testen svarer med de samme filene appen bruker.
const fontCss = Object.keys(fonts)
  .map((k) => {
    const [family, weight] = k.split(":");
    return `@font-face{font-family:"${family}";font-weight:${weight};font-display:block;src:url(https://fonts.gstatic.com/local/${encodeURIComponent(k)}.woff2) format("woff2")}`;
  })
  .join("\n");

async function routePrototype(page) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "file:") return route.continue();
    if (url.host === "fonts.googleapis.com") return route.fulfill({ contentType: "text/css", body: fontCss });
    if (url.host === "fonts.gstatic.com" && url.pathname.startsWith("/local/")) {
      const key = decodeURIComponent(url.pathname.slice(7, -6));
      return route.fulfill({ contentType: "font/woff2", body: await readFile(require.resolve(fonts[key])) });
    }
    if (url.host === "cdn.jsdelivr.net" && url.pathname.includes("qrcode")) {
      return route.fulfill({ contentType: "text/javascript", body: await readFile(join(root, "node_modules", "qrcode-generator", "dist", "qrcode.js")) });
    }
    return route.abort();
  });
}

async function shot(page, file) {
  await page.addStyleTag({ content: HIDE });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const buf = await page.screenshot({ fullPage: true, animations: "disabled" });
  await writeFile(file, buf);
  return PNG.sync.read(buf);
}

function compare(a, b, file) {
  const w = Math.max(a.width, b.width);
  const h = Math.max(a.height, b.height);
  const pad = (img) => {
    if (img.width === w && img.height === h) return img;
    const p = new PNG({ width: w, height: h });
    p.data.fill(255);
    PNG.bitblt(img, p, 0, 0, img.width, img.height, 0, 0);
    return p;
  };
  const diff = new PNG({ width: w, height: h });
  const n = pixelmatch(pad(a).data, pad(b).data, diff.data, w, h, { threshold: 0.1 });
  return writeFile(file, PNG.sync.write(diff)).then(() => ({ percent: (100 * n) / (w * h), size: [a.width, a.height, b.width, b.height] }));
}

// Setter appen i samme tilstand som prototypen: stemmene fra salen for hånd, og kåringen i foto fram til samme steg
async function prepareShow(env, data) {
  const ctx = await env.newContext({ extraHTTPHeaders: { "x-test-admin": "admin@example.com" } });
  const api = (body) => ctx.request.post(`${env.origin}/api/show`, { headers: { origin: env.origin }, data: body });
  // Koden for salen finnes i prototypen (482 913). Her lages en tilfeldig, og teksten med koden sammenlignes ikke.
  await api({ action: "newcode" });
  for (const cat of ["film", "reels", "foto"]) {
    await api({ action: "category", cat });
    await api({ action: "prepare" });
    const counts = Object.fromEntries(Object.entries(data.hall[cat]).map(([id, v]) => [id, { hall: v.hall }]));
    const r = await api({ action: "manual", counts });
    if (!r.ok()) throw new Error(`Stemmer for hånd i ${cat}: ${await r.text()}`);
  }
  // I prototypen er foto ved jurygruppe 1, bidrag 6, med begrunnelsen vist (jg 0, jStep 5, sub 1): 8 bidrag vist,
  // presentasjonen avsluttet og avsløringen startet. Med topp 5 får de 3 svakeste poengene samlet i ett steg, så 2 bidrag
  // med begrunnelse og poeng (2 steg hver), pluss én begrunnelse.
  for (let i = 0; i < 8 + 1 + 1 + 1 + 2 * 2 + 1; i++) {
    const r = await api({ action: "next" });
    if (!r.ok()) throw new Error(`Neste: ${await r.text()}`);
  }
  const page = await ctx.newPage();
  await page.goto(`${env.origin}/kontroll`);
  await page.waitForFunction(() => document.querySelector("#cNext")?.textContent.trim() !== "Neste", null, { timeout: 10_000 }).catch(() => {});
  const reached = (await page.locator("#cNext").textContent()).trim();
  await ctx.close();
  return reached;
}

async function main() {
  const only = process.argv.slice(2);
  const views = only.length ? VIEWS.filter((v) => only.includes(v.id) || only.includes(v.name)) : VIEWS;
  await mkdir(out, { recursive: true });
  const data = sampleData();
  const env = await setup({ sample: true });
  const protoUrl = pathToFileURL(join(root, "reference", "prototype.html")).href;
  const results = [];
  try {
    // Neste-knappen i prototypen ved starttilstanden, som appen skal kjøres fram til
    const probe = await env.browser.newPage();
    await routePrototype(probe);
    await probe.clock.setFixedTime(NOW);
    await probe.goto(`${protoUrl}#skjerm`);
    const protoLabel = await probe.locator("#sNext").textContent();
    await probe.close();
    const reached = await prepareShow(env, data);

    // Innlogging som jury (adressen til Fotojury i eksempeldataene)
    const juryState = await (async () => {
      const ctx = await env.newContext();
      const page = await ctx.newPage();
      await loginAs(env, page, "jury@fotoklubb.eksempel.no", "Anne", "/jury");
      const state = await ctx.storageState();
      await ctx.close();
      return state;
    })();

    // Innlogging som deltaker uten bidrag (prototypen har ingen innsendte bidrag i eksempeldataene)
    const participantState = await (async () => {
      const ctx = await env.newContext();
      const page = await ctx.newPage();
      await loginAs(env, page, PARTICIPANT.email, PARTICIPANT.name);
      const state = await ctx.storageState();
      await ctx.close();
      return state;
    })();

    for (const view of views) {
      const key = view.name ?? view.id;
      const now = view.now ?? NOW;
      for (const width of WIDTHS) {
        for (const theme of THEMES) {
          const name = `${key}-${width}-${theme}`;
          const opts = { viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: "reduce", deviceScaleFactor: 1 };
          const appHeaders = { "x-test-now": now.toISOString(), ...(view.as === "admin" ? { "x-test-admin": "admin@example.com" } : {}) };
          // bypassCSP: bare for stilen som skjuler menyen (HIDE). CSP-en testes i ende-til-ende-testene.
          const actx = await env.browser.newContext({
            ...opts,
            bypassCSP: true,
            extraHTTPHeaders: appHeaders,
            ...(view.as === "jury" ? { storageState: juryState } : view.as === "participant" ? { storageState: participantState } : {}),
          });
          const app = await actx.newPage();
          await app.clock.setFixedTime(now);
          await app.goto(env.origin + view.app);
          // Sidene for kåringen fylles over WebSocket: vent til de har fått tilstanden
          if (view.as === "admin") await app.waitForTimeout(1500);
          const texts = [];
          for (const [sel] of TEXT_FROM_APP[key] ?? []) texts.push([`#v-${view.id} ${sel}`, await app.evaluate(readTexts, `#v-${view.id} ${sel}`)]);
          const htmls = [];
          for (const [sel] of HTML_FROM_APP[key] ?? []) htmls.push([`#v-${view.id} ${sel}`, await app.evaluate((q) => document.querySelector(q)?.innerHTML ?? null, `#v-${view.id} ${sel}`)]);
          for (const [sel] of APP_ONLY[key] ?? []) await app.evaluate((q) => document.querySelectorAll(q).forEach((el) => el.style.setProperty("display", "none", "important")), `#v-${view.id} ${sel}`);
          const b = await shot(app, join(out, `${name}-app.png`));
          await actx.close();

          const pctx = await env.browser.newContext(opts);
          const proto = await pctx.newPage();
          await routePrototype(proto);
          await proto.clock.setFixedTime(now);
          await proto.goto(`${protoUrl}#${view.id}`);
          if (view.pub) {
            await proto.addStyleTag({ path: join(root, "public", "assets", "design.css") });
            await proto.evaluate(() => document.body.classList.add("pub"));
          }
          if (view.proto) await view.proto(proto, PARTICIPANT);
          for (const t of texts) await proto.evaluate(writeTexts, t);
          for (const [sel, h] of htmls) await proto.evaluate(([q, v]) => { const el = document.querySelector(q); if (el && v !== null) el.innerHTML = v; }, [sel, h]);
          for (const [sel] of PROTOTYPE_ONLY[key] ?? []) await proto.evaluate((q) => document.querySelectorAll(q).forEach((el) => el.style.setProperty("display", "none", "important")), `#v-${view.id} ${sel}`);
          const a = await shot(proto, join(out, `${name}-prototype.png`));
          await pctx.close();

          const r = await compare(a, b, join(out, `${name}-diff.png`));
          results.push({ view: key, width, theme, ...r });
          console.log(`${name.padEnd(24)} ${r.percent.toFixed(2).padStart(6)} %`);
        }
      }
    }
    const worst = Object.values(Object.groupBy(results, (r) => r.view)).map((rs) => ({ view: rs[0].view, max: Math.max(...rs.map((r) => r.percent)) }));
    const report = [
      `# Visuell sammenligning med prototypen`,
      "",
      `Grense: ${MAX} %. Kåringen i appen kjørt fram til «${reached}» (prototypen: «${protoLabel}»).`,
      "",
      "| Visning | Bredde | Tema | Avvik | Prototype (b×h) | App (b×h) |",
      "|---|---|---|---|---|---|",
      ...results.map((r) => `| ${r.view} | ${r.width} | ${r.theme} | ${r.percent.toFixed(2)} % | ${r.size[0]}×${r.size[1]} | ${r.size[2]}×${r.size[3]} |`),
      "",
      "Tekst fra appen i prototypen (oppbyggingen sammenlignes, teksten er bestemt for appen):",
      "",
      ...Object.entries(TEXT_FROM_APP).flatMap(([v, list]) => list.map(([sel, why]) => `- ${v} \`${sel}\`: ${why}`)),
      "",
      "Bare i prototypen (skjult i prototypen):",
      "",
      ...Object.entries(PROTOTYPE_ONLY).flatMap(([v, list]) => list.map(([sel, why]) => `- ${v} \`${sel}\`: ${why}`)),
      "",
      "Bare i appen (skjult i appen):",
      "",
      ...Object.entries(APP_ONLY).flatMap(([v, list]) => list.map(([sel, why]) => `- ${v} \`${sel}\`: ${why}`)),
      "",
      "Innhold fra appen i prototypen (flere avsnitt i appen, samme elementer og klasser):",
      "",
      ...Object.entries(HTML_FROM_APP).flatMap(([v, list]) => list.map(([sel, why]) => `- ${v} \`${sel}\`: ${why}`)),
      "",
    ].join("\n");
    await writeFile(join(out, "report.md"), report);
    await writeFile(join(out, "results.json"), JSON.stringify({ max: MAX, reached, protoLabel, results }, null, 2));
    const failed = worst.filter((w) => w.max >= MAX);
    console.log(failed.length ? `Over ${MAX} %: ${failed.map((f) => `${f.view} (${f.max.toFixed(2)} %)`).join(", ")}` : `Alle visningene er under ${MAX} %.`);
    process.exitCode = failed.length ? 1 : 0;
  } finally {
    await env.close();
  }
}

await main();
