// «Logg ut» er en lenke i statusen, som i prototypen. Utloggingen er en POST: lenken sender skjemaet. Uten JavaScript
// går lenken til /logg-ut, som ber om å bekrefte med en knapp.
const link = document.getElementById("dOut");
const form = document.getElementById("dOutForm");
link?.addEventListener("click", (e) => {
  e.preventDefault();
  form.submit();
});
