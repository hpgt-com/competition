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
}

async function save(card) {
  const body = new URLSearchParams(new FormData(card));
  body.set("member", member.value);
  const msg = document.getElementById("jDelMsg");
  try {
    const res = await fetch(card.action, { method: "POST", headers: { accept: "application/json" }, body });
    const r = await res.json().catch(() => ({}));
    msg.textContent = res.ok ? "" : r.error || `Kunne ikke lagre (${res.status})`;
  } catch {
    msg.textContent = "Kunne ikke lagre. Sjekk nettet og prøv igjen.";
  }
}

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
