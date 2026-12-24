// To trykk for det som ikke kan angres, som twoStep i prototypen: skjemaer med data-twostep sendes først når knappen
// trykkes en gang til innen fem sekunder. Uten JavaScript sendes skjemaet med ett trykk.
for (const form of document.querySelectorAll("form[data-twostep]")) {
  let timer = null;
  form.addEventListener("submit", (e) => {
    if (timer) return;
    e.preventDefault();
    const button = form.querySelector("button[type=submit]");
    const label = button.textContent;
    button.textContent = form.dataset.twostep || "Trykk igjen for å bekrefte";
    timer = setTimeout(() => {
      button.textContent = label;
      timer = null;
    }, 5000);
  });
}
