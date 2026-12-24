// Felles for storskjermen, kontrollen og fjernkontrollen: tilkobling, kommandoer og tastatur (også klikkere, som sender
// Page Up/Page Down, piltaster eller B).
// role: «kontroll» for Kåring, som er den eneste som får fasiten
export function connect(onView, onStatus, role = "") {
  let retry = 1000;
  const open = () => {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/skjerm${role ? `?rolle=${role}` : ""}`);
    let ping;
    ws.addEventListener("open", () => {
      retry = 1000;
      onStatus(true);
      ping = setInterval(() => ws.readyState === 1 && ws.send("ping"), 25_000);
    });
    ws.addEventListener("message", (e) => {
      if (e.data === "pong") return;
      try {
        const m = JSON.parse(e.data);
        if (m.type === "view") onView(m.view);
      } catch {
        // ignoreres
      }
    });
    ws.addEventListener("close", () => {
      clearInterval(ping);
      onStatus(false);
      setTimeout(open, (retry = Math.min(15_000, retry * 2)));
    });
  };
  open();
}

export async function command(action, args = {}) {
  const res = await fetch("/api/show", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...args }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Feil ${res.status}`);
  return body;
}

export function keys(onError) {
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea, select")) return;
    const map = { ArrowRight: "next", PageDown: "next", " ": "next", Enter: "next", ArrowLeft: "undo", PageUp: "undo", b: "pause", B: "pause", ".": "pause", q: "join", Q: "join", v: "all", V: "all", t: "thanks", T: "thanks" };
    const action = map[e.key];
    if (!action) return;
    e.preventDefault();
    command(action).catch((err) => onError(err.message));
  });
}

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c !== null && c !== undefined) node.append(c);
  return node;
}

export const pts = (v) => (v === null || v === undefined ? "–" : String(v));
