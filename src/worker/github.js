// Pull request til hpgt-web med konkurransesiden og bildene (beslutning 0003), som GitHub-appen «HPGT Competition».
// Appen har Contents og Pull requests (skrive) på hpgt-web, og Issues (skrive) på form-submissions for «Meld fra». For hver publisering bes GitHub om et token som varer
// én time og bare gjelder hpgt-web. Innloggingen er den samme som i hpgt-web (worker/github-app.js).
//
//   GH_APP_ID, GH_APP_INSTALLATION_ID   ikke hemmelige, variabler i wrangler.jsonc
//   GITHUB_APP_PRIVATE_KEY              .pem-fila fra GitHub, som secret på Workeren
//   PUBLISH_REPO                        «hpgt-com/hpgt-web»
//   REPORT_REPO                         «hpgt-com/form-submissions», for «Meld fra» (bare Issues)

const API = "https://api.github.com";
const HEADERS = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "hpgt-competition" };

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const utf8 = (s) => new TextEncoder().encode(s);

function der(tag, content) {
  const n = content.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  return Uint8Array.from([tag, ...len, ...content]);
}

// GitHub gir nøkkelen som PKCS#1. WebCrypto vil ha PKCS#8, så den pakkes inn.
export function pkcs8(pem) {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const raw = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  if (!/BEGIN RSA PRIVATE KEY/.test(pem)) return raw;
  const rsaOid = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  return der(0x30, [0x02, 0x01, 0x00, ...der(0x30, rsaOid), ...der(0x04, [...raw])]);
}

export async function appJwt(appId, pem, now = Date.now()) {
  const key = await crypto.subtle.importKey("pkcs8", pkcs8(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const t = Math.floor(now / 1000);
  const header = b64url(utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(utf8(JSON.stringify({ iat: t - 60, exp: t + 540, iss: String(appId) })));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, utf8(`${header}.${claims}`));
  return `${header}.${claims}.${b64url(sig)}`;
}

export const configured = (env) => !!(env.GH_APP_ID && env.GH_APP_INSTALLATION_ID && env.GITHUB_APP_PRIVATE_KEY && env.PUBLISH_REPO);

// Et token for én time, bare for ett repo og bare med rettighetene som trengs
async function token(env, repo = env.PUBLISH_REPO, permissions = { contents: "write", pull_requests: "write" }) {
  const jwt = await appJwt(env.GH_APP_ID, env.GITHUB_APP_PRIVATE_KEY);
  const r = await fetch(`${env.GITHUB_API || API}/app/installations/${encodeURIComponent(env.GH_APP_INSTALLATION_ID)}/access_tokens`, {
    method: "POST",
    headers: { ...HEADERS, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ repositories: [repo.split("/")[1]], permissions }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`GitHub (token) svarte ${r.status}`);
  return (await r.json()).token;
}

function client(env, tok, repo = env.PUBLISH_REPO) {
  const base = `${env.GITHUB_API || API}/repos/${repo}`;
  return async (method, path, body) => {
    const r = await fetch(`${base}${path}`, {
      method,
      headers: { ...HEADERS, Authorization: `Bearer ${tok}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 404 && method === "GET") return null;
    if (!r.ok) throw new Error(`GitHub (${method} ${path.split("?")[0]}) svarte ${r.status}`);
    return r.status === 204 ? null : r.json();
  };
}

// Dagens side fra main, eller null
export async function currentPage(env, path) {
  const gh = client(env, await token(env));
  const file = await gh("GET", `/contents/${path}?ref=main`);
  if (!file) return null;
  return new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
}

// files: [{ path, base64 }]. Lager én commit på en ny branch fra main og en pull request. Gir adressen til PR-en.
export async function createPullRequest(env, { branch, title, body, files }) {
  const gh = client(env, await token(env));
  const main = await gh("GET", "/git/ref/heads/main");
  const baseCommit = await gh("GET", `/git/commits/${main.object.sha}`);
  const tree = [];
  for (const f of files) {
    const blob = await gh("POST", "/git/blobs", { content: f.base64, encoding: "base64" });
    tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const newTree = await gh("POST", "/git/trees", { base_tree: baseCommit.tree.sha, tree });
  const commit = await gh("POST", "/git/commits", { message: title, tree: newTree.sha, parents: [main.object.sha] });
  await gh("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });
  const pr = await gh("POST", "/pulls", { title, head: branch, base: "main", body });
  return pr.html_url;
}

// «Meld fra»: en sak i det private repoet REPORT_REPO (hpgt-com/form-submissions), med token som bare kan lage saker der
export const reportConfigured = (env) => !!(env.GH_APP_ID && env.GH_APP_INSTALLATION_ID && env.GITHUB_APP_PRIVATE_KEY && env.REPORT_REPO);

export async function createIssue(env, { title, body, labels }) {
  const gh = client(env, await token(env, env.REPORT_REPO, { issues: "write" }), env.REPORT_REPO);
  return (await gh("POST", "/issues", { title, body, labels })).number;
}
