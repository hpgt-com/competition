// Juryens side: lagrer et kort når et felt endres, som i prototypen, og oppdaterer summen og plassen. Navnet velges én
// gang øverst og sendes med. Ingen HTML fra strenger (Trusted Types).
const root = document.getElementById("v-jury");
const member = document.getElementById("jMember");
const locked = root?.dataset.locked === "1";
const groupName = document.querySelector("#jBanner b")?.textContent ?? "";
const cards = [...document.querySelectorAll(".jcard")];

const values = (card) => [1, 2, 3, 4].map((k) => {
  const v = card.querySelector(`[name=c${k}]`).value;
  return v === "" ? null : Number(v);
});
const inhabil = (card) => card.querySelector("[name=inhabil]").checked;

function sums() {
  const all = cards.map((c) => (inhabil(c) || values(c).some((v) => v == null) ? null : values(c).reduce((a, b) => a + b, 0)));
  cards.forEach((card, i) => {
    const el = card.querySelector(".jsum");
    const v = all[i];
    const small = document.createElement("small");
    el.classList.toggle("miss", !inhabil(card) && v == null);
    if (inhabil(card)) {
      small.textContent = "Inhabil, teller ikke";
      el.replaceChildren("–", small);
    } else if (v == null) {
      small.textContent = "Mangler poeng";
      el.replaceChildren(`${values(card).reduce((a, b) => a + (b || 0), 0)}/40`, small);
    } else {
      small.textContent = `Plass ${1 + all.filter((o) => o != null && o > v).length} hos ${groupName}`;
      el.replaceChildren(`${v}/40`, small);
    }
  });
}

function enable() {
  const off = locked || !member.value;
  for (const card of cards) {
    const inh = inhabil(card);
    for (const input of card.querySelectorAll("input[type=number], textarea")) input.disabled = off || inh;
    card.querySelector("[name=inhabil]").disabled = off;
  }
  document.getElementById("jInfo").textContent = locked ? document.getElementById("jInfo").textContent
    : !member.value ? "Velg navnet ditt for å begynne."
    : "Gi 1–10 poeng per kriterium (maks 40). Begrunnelsen vises på storskjermen. Kryss av for inhabil hvis du kjenner deltakeren, da teller bare de andre juryene for det bidraget.";
  document.querySelector("#jDeliverP [name=member]").value = member.value;
  deliverable();
}

// «Lever» åpnes når alle vurderingene er lagret og navnet er valgt. Serveren teller (missingForGroup). Et kort som ikke
// er lagret, holder knappen stengt, så en gammel poengsum aldri blir låst.
const deliver = document.getElementById("jDeliverP");
let missing = Number(deliver?.dataset.missing ?? 0);
const unsaved = new Map(); // kort → { sending, failed, timer }
function deliverable() {
  if (locked) return;
  document.getElementById("jDelStat").textContent = unsaved.size
    ? [...unsaved.values()].some((s) => s.failed) ? "Noen vurderinger er ikke lagret ennå." : "Lagrer …"
    : missing
      ? `${missing} ${missing === 1 ? "vurdering" : "vurderinger"} mangler i alle kategorier til sammen. Bidrag merket inhabil teller som ferdige.`
      : "Alle bidrag i alle kategorier er vurdert. Klar til levering.";
  document.getElementById("jDeliver").disabled = missing > 0 || !member.value || unsaved.size > 0;
}

// keepalive: lagringen fullføres også når siden forlates, for eksempel når en annen kategori åpnes
function request(card, signal = AbortSignal.timeout(15_000)) {
  const body = new URLSearchParams(new FormData(card));
  body.set("member", member.value);
  return fetch(card.action, { method: "POST", headers: { accept: "application/json" }, body, keepalive: true, signal });
}

// Én lagring om gangen per kort. Endres kortet mens det lagres, lagres det en gang til med de nyeste verdiene, så en treg
// forespørsel ikke overskriver en nyere.
function save(card) {
  const s = unsaved.get(card) ?? {};
  clearTimeout(s.timer);
  s.again = !!s.sending;
  s.failed = false;
  unsaved.set(card, s);
  deliverable();
  if (!s.sending) send(card, s);
}

async function send(card, s) {
  s.sending = true;
  let error = "";
  let retry = false;
  try {
    s.abort = new AbortController();
    const res = await request(card, AbortSignal.any([s.abort.signal, AbortSignal.timeout(15_000)]));
    const r = await res.json().catch(() => ({}));
    // Er økten utløpt, sendes forespørselen videre til innloggingen, som svarer 200 med HTML
    if (r.ok === true) missing = Number.isInteger(r.missing) ? r.missing : missing;
    else if (res.redirected) error = "Du er logget ut, og den siste endringen er ikke lagret. Last siden på nytt og logg inn.";
    else {
      error = r.error || `Kunne ikke lagre (${res.status})`;
      retry = res.status >= 500;
    }
  } catch {
    error = "Kunne ikke lagre. Sjekk nettet. Vi prøver igjen av oss selv.";
    retry = true;
  }
  s.sending = false;
  if (s.again) {
    s.again = false;
    return send(card, s);
  }
  if (error) {
    s.failed = true;
    if (retry) s.timer = setTimeout(() => save(card), 5000);
  } else unsaved.delete(card);
  if (error || ![...unsaved.values()].some((x) => x.failed)) document.getElementById("jDelMsg").textContent = error;
  deliverable();
}

window.addEventListener("online", () => {
  for (const [card, s] of unsaved) if (s.failed) save(card);
});
// Det som venter på en tidligere lagring, sendes før siden forsvinner. Den tidligere avbrytes, så den ikke kommer fram
// etterpå med gamle verdier.
window.addEventListener("pagehide", () => {
  for (const [card, s] of unsaved) {
    if (!s.again && !s.failed) continue;
    s.again = false;
    s.abort?.abort();
    request(card).catch(() => {});
  }
});
window.addEventListener("beforeunload", (e) => {
  if ([...unsaved.values()].some((s) => s.failed)) e.preventDefault();
});

if (root && !locked) {
  for (const card of cards) {
    card.addEventListener("change", () => {
      enable();
      sums();
      save(card);
    });
    card.addEventListener("submit", (e) => e.preventDefault());
  }
  member.addEventListener("change", enable);
  enable();
}
