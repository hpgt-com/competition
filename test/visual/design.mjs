// Skjermbilder av appen og den klikkbare prototypen for den nye designen (reference/design-2027, beslutning 0009),
// side om side for hver visning på mobil, nettbrett og PC. Bildene sammenlignes ikke piksel for piksel, fordi
// prototypen har egne eksempeldata: de er til gjennomgang for øyet. Bruk: `node test/visual/design.mjs [visning …]`.
// Bildene havner i test/visual/out/design/ (<visning>-<bredde>-app.png og -prototype.png).
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setup, loginAs } from "../e2e/helpers.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const out = join(root, "test", "visual", "out", "design");
const proto = pathToFileURL(join(root, "reference", "design-2027", "index.html")).href;
const BEFORE_DEADLINE = new Date("2027-10-01T12:00:00+02:00");
const JURY_TIME = new Date("2027-11-01T12:00:00+01:00");
const SHOW_NIGHT = new Date("2027-11-27T20:30:00+01:00");

// app: adressen i appen, hash: visningen i prototypen, as: hvem som er logget inn, now: klokken i appen
export const VIEWS = [
  { id: "forside", app: "/", hash: "start", now: BEFORE_DEADLINE },
  { id: "logg-inn", app: "/delta", hash: "logg-inn", now: BEFORE_DEADLINE },
  { id: "mine", app: "/mine", hash: "mine", as: "participant", now: BEFORE_DEADLINE },
  { id: "jury", app: "/jury", hash: "jury", as: "jury", now: JURY_TIME },
  { id: "stem-nett", app: "/stem-nett", hash: "stem-nett", as: "participant", now: JURY_TIME },
  { id: "stem-sal", app: "/stem", hash: "stem-sal", now: SHOW_NIGHT },
  { id: "regler", app: "/regler", hash: "start", now: BEFORE_DEADLINE },
  { id: "admin", app: "/admin", hash: "admin", as: "admin", now: BEFORE_DEADLINE },
  { id: "admin-bidrag", app: "/admin/bidrag", hash: "admin-bidrag", as: "admin", now: BEFORE_DEADLINE },
  { id: "admin-jury", app: "/admin/jury", hash: "admin-jury", as: "admin", now: BEFORE_DEADLINE },
  { id: "admin-karing", app: "/kontroll", hash: "admin-karing", as: "admin", now: SHOW_NIGHT },
  { id: "admin-mer", app: "/admin/mer", hash: "admin-mer", as: "admin", now: BEFORE_DEADLINE },
  { id: "admin-premier", app: "/admin/premier", hash: "admin-premier", as: "admin", now: BEFORE_DEADLINE },
  { id: "admin-tilgang", app: "/admin/tilgang", hash: "admin-tilgang", as: "admin", now: BEFORE_DEADLINE },
  { id: "admin-medlemmer", app: "/admin/medlemmer", hash: "admin-medlemmer", as: "admin", now: BEFORE_DEADLINE },
  { id: "admin-publiser", app: "/admin/publiser", hash: "admin-publiser", as: "admin", now: BEFORE_DEADLINE },
];
const WIDTHS = [1440, 834, 390];
const PARTICIPANT = { email: "kari@example.com", name: "Kari Testesen" };

async function main() {
  const only = process.argv.slice(2);
  const views = only.length ? VIEWS.filter((v) => only.includes(v.id)) : VIEWS;
  await mkdir(out, { recursive: true });
  const env = await setup({ sample: true });
  try {
    const state = async (email, name, start) => {
      const ctx = await env.newContext();
      await loginAs(env, await ctx.newPage(), email, name, start);
      const s = await ctx.storageState();
      await ctx.close();
      return s;
    };
    const states = { participant: await state(PARTICIPANT.email, PARTICIPANT.name, "/delta"), jury: await state("jury@fotoklubb.eksempel.no", "Anne", "/jury") };
    for (const view of views) {
      for (const width of WIDTHS) {
        const opts = { viewport: { width, height: 900 }, reducedMotion: "reduce", deviceScaleFactor: 1 };
        const ctx = await env.browser.newContext({
          ...opts,
          extraHTTPHeaders: { "x-test-now": view.now.toISOString(), ...(view.as === "admin" ? { "x-test-admin": "admin@example.com" } : {}) },
          ...(states[view.as] ? { storageState: states[view.as] } : {}),
        });
        const app = await ctx.newPage();
        await app.clock.setFixedTime(view.now);
        await app.goto(env.origin + view.app);
        await app.waitForTimeout(view.as === "admin" ? 1200 : 300);
        await app.screenshot({ path: join(out, `${view.id}-${width}-app.png`), fullPage: true, animations: "disabled" });
        await ctx.close();

        const pctx = await env.browser.newContext(opts);
        const p = await pctx.newPage();
        await p.route("**/*", (r) => (r.request().url().startsWith("file:") ? r.continue() : r.abort()));
        await p.goto(proto);
        if (view.as === "participant") {
          await p.evaluate(() => (location.hash = "logg-inn"));
          await p.click("[data-act=google]");
        }
        await p.evaluate((h) => (location.hash = h), view.hash);
        await p.waitForTimeout(300);
        await p.addStyleTag({ content: ".pbar,.tour{display:none!important}" });
        await p.screenshot({ path: join(out, `${view.id}-${width}-prototype.png`), fullPage: true, animations: "disabled" });
        await pctx.close();
        console.log(`${view.id}-${width}`);
      }
    }
  } finally {
    await env.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
