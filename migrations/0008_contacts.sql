-- Kontakter for jury og sponsorer (Admin → Kontakter): hvem arrangøren tenker å spørre, når e-posten ble sendt og
-- svaret. Bare i databasen, aldri i repoet. Tabellen blir stående ved nytt år og sletting av personopplysninger,
-- fordi den gjelder samarbeidspartnere, ikke deltakere, og den er ikke med i sikkerhetskopien.
CREATE TABLE contacts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('jury', 'sponsor', 'annet')),
  name TEXT NOT NULL,
  person TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planlagt' CHECK (status IN ('planlagt', 'sendt', 'ja', 'nei', 'ingen')),
  sent_at TEXT,
  replied_at TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT NOT NULL
);
