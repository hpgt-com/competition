-- Medlemslisten fra KlubbAdmin (Admin → Medlemsliste, beslutning 0009): e-postadressen og innmeldingsdatoen til
-- medlemmene, for å godkjenne bidrag fra medlemmer automatisk. Ingen navn. Lastes opp av arrangøren ved starten av
-- sesongen og erstattes hver gang. Slettes sammen med de andre personopplysningene (src/worker/lifecycle.js).
CREATE TABLE members (
  email TEXT PRIMARY KEY,
  joined TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
