// Starter den bygde appen lokalt i workerd (Cloudflares kjøremiljø, via `wrangler dev`) med oppsettet for
// driftsmiljøet i wrangler.jsonc: de samme statiske filene, _headers, Workeren og en lokal D1 med migreringene. Det er
// det samme som publiseres, ikke en egen utviklingsserver. Krever at `npm run build` er kjørt.
// Data ligger i en ny mappe per kjøring, så testene ikke påvirker hverandre eller `npm run dev`.
import { spawn, execFile } from "node:child_process";
import { mkdtemp, rm, access } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = fileURLToPath(new URL("../..", import.meta.url));
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" };

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

// seedSql: SQL som kjøres i den lokale databasen etter migreringene (lasttesten bruker det)
// sample: eksempeldataene fra prototypen (scripts/seed-sample.mjs), med filene i den lokale R2
// microsoft: viser «Fortsett med Microsoft» (MICROSOFT_CLIENT_ID), ellers er knappen skjult som i drift uten klient
export async function startServer({ seedSql, sample = false, microsoft = false } = {}) {
  await access(join(root, "dist", "_headers")).catch(() => {
    throw new Error("dist/ mangler: kjør `npm run build` først");
  });
  const persist = await mkdtemp(join(tmpdir(), "competition-e2e-"));
  await promisify(execFile)(wrangler, ["d1", "migrations", "apply", "DB", "--local", "--persist-to", persist], { cwd: root, env });
  if (seedSql) await promisify(execFile)(wrangler, ["d1", "execute", "DB", "--local", "--persist-to", persist, "--command", seedSql], { cwd: root, env });
  if (sample) await promisify(execFile)(process.execPath, [join(root, "scripts", "seed-sample.mjs"), "--local", "--persist", persist], { cwd: root, env });
  const port = await freePort();
  // E2E_TEST_MODE: Turnstile godtar «test-pass» og admin godtar X-Test-Admin, bare på 127.0.0.1 (src/worker/http.js).
  // UPLOAD_PART_MB: små deler, så testene kan laste opp flere deler uten store filer.
  // ADMIN_OWNERS: eierne av admin i testene (beslutning 0008). Andre adresser i X-Test-Admin må legges til i admin.
  // GOOGLE_CLIENT_ID: viser «Logg inn med Google». Svaret fra Google lages av testen (src/worker/oauth.js).
  const args = ["dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", persist, "--show-interactive-dev-session=false",
    "--var", "E2E_TEST_MODE:1", "--var", "ADMIN_OWNERS:admin@example.com,last@example.com", "--var", "UPLOAD_PART_MB:5", "--var", "GOOGLE_CLIENT_ID:test-client.apps.googleusercontent.com"];
  if (microsoft) args.push("--var", "MICROSOFT_CLIENT_ID:00000000-0000-4000-8000-000000000001");
  const child = spawn(wrangler, args, {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  // localhost, ikke 127.0.0.1: Chrome lagrer bare Secure-informasjonskapsler over http på localhost
  const origin = `http://localhost:${port}`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`wrangler dev stoppet:\n${output}`);
    try {
      const res = await fetch(`${origin}/api/health`);
      if (res.status === 200) break;
    } catch {
      // ikke klar ennå
    }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`wrangler dev svarte ikke innen 60 s:\n${output}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  const close = async () => {
    child.kill("SIGTERM");
    await new Promise((r) => (child.exitCode !== null ? r() : child.once("exit", r)));
    await rm(persist, { recursive: true, force: true });
  };
  const sql = async (command) => {
    const { stdout } = await promisify(execFile)(wrangler, ["d1", "execute", "DB", "--local", "--persist-to", persist, "--json", "--command", command], { cwd: root, env });
    return JSON.parse(stdout)[0].results;
  };
  return { origin, close, output: () => output, sql };
}
