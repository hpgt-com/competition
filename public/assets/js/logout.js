// «Logg ut» er en lenke (i toppen og i statusen). Utloggingen er en POST: lenken sender skjemaet. Uten JavaScript går
// lenken til /logg-ut, som ber om å bekrefte med en knapp.
for (const [linkId, formId] of [["dOut", "dOutForm"], ["topOut", "topOutForm"]]) {
  const link = document.getElementById(linkId);
  const form = document.getElementById(formId);
  if (!link || !form) continue;
  link.addEventListener("click", (e) => {
    e.preventDefault();
    form.submit();
  });
}
