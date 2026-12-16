// Regler for medlemslisten (beslutning 0009), uten avhengigheter, så både Workeren og sidene kan bruke dem.

// Datoen innmeldingen må være senest: fristen minus antall måneder (YYYY-MM-DD), eller null uten krav
export function joinedBy(settings) {
  const m = Number(settings.minMemberMonths) || 0;
  if (!m) return null;
  const d = new Date(`${settings.deadline.slice(0, 10)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - m);
  return d.toISOString().slice(0, 10);
}

// Status for en e-postadresse: none (ingen liste), match, late (meldt inn for sent) eller miss (ikke i listen)
export function memberState(listSize, row, settings) {
  if (!listSize) return { state: "none" };
  if (!row) return { state: "miss" };
  const by = joinedBy(settings);
  if (by && (!row.joined || row.joined > by)) return { state: "late", joined: row.joined, by };
  return { state: "match", joined: row.joined };
}

