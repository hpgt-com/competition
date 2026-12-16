// Typene, statusene og hakene for kontakter (Admin → Kontakter), felles for Workeren og sidene
export const CONTACT_KINDS = { jury: "Jury", sponsor: "Sponsor", annet: "Annet" };
export const CONTACT_STATUS = { planlagt: "Planlagt", sendt: "Sendt", ja: "Ja", nei: "Nei", ingen: "Ikke svart" };

// Hakene i oversikten, i rekkefølge. «spurt», «ja» og «nei» styrer statusen, de andre har hver sin dato.
export const CONTACT_STEPS = {
  spurt: { label: "Spurt", kinds: ["jury", "sponsor", "annet"] },
  ja: { label: "Ja", kinds: ["jury", "sponsor", "annet"] },
  nei: { label: "Nei", kinds: ["jury", "sponsor", "annet"] },
  logo: { label: "Logo mottatt", column: "logo_at", kinds: ["jury", "sponsor"] },
  avtalt: { label: "Premie avtalt", column: "prize_agreed_at", kinds: ["sponsor"] },
  mottatt: { label: "Premie mottatt", column: "prize_received_at", kinds: ["sponsor"] },
};

export function stepDone(c, step) {
  if (step === "spurt") return c.status !== "planlagt";
  if (step === "ja" || step === "nei") return c.status === step;
  return Boolean(c[CONTACT_STEPS[step].column]);
}
