// Stemmesiden i salen: lytter etter endringer (stemmingen åpner, stenger eller bytter kategori) og laster siden på nytt.
// Skjemaet virker uten dette skriptet.
const live = document.getElementById("v-stem");
let wasOpen = live?.dataset.open === "1";
let cat = live?.dataset.cat;
let retry = 1000;

function connect() {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/stem`);
  let ping;
  ws.addEventListener("open", () => {
    retry = 1000;
    ping = setInterval(() => ws.readyState === 1 && ws.send("ping"), 25_000);
  });
  ws.addEventListener("message", (e) => {
    if (e.data === "pong") return;
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    if (m.type !== "voter") return;
    const focused = document.activeElement && document.activeElement.closest("form");
    if (m.open !== wasOpen || m.cat !== cat) {
      wasOpen = m.open;
      cat = m.cat;
      // Ikke last på nytt mens noen skriver koden
      if (!focused) location.assign(`/stem?kat=${m.cat}`);
    }
  });
  ws.addEventListener("close", () => {
    clearInterval(ping);
    setTimeout(connect, (retry = Math.min(30_000, retry * 2)));
  });
}
if (live) connect();
