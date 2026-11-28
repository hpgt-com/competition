-- Første migrering: innstillinger og logg. Resten av datamodellen (bidrag, jurygrupper, poeng, stemmer) kommer i
-- fasene som trenger den. Migreringene kjøres av publiseringen (.github/workflows/deploy.yml) før Workeren publiseres,
-- og endres aldri etter at de er kjørt: en endring er en ny fil.

-- Innstillingene for året (frister, vekter, perioder). Verdien er JSON.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT NOT NULL
);

-- Alle endringer logges (AGENTS.md). Ingen IP-adresser eller nettleserinfo. actor er e-posten fra Access eller
-- «system». Raden endres og slettes aldri, unntatt ved sletting av personopplysninger etter fristen.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  subject TEXT,
  details TEXT
);

CREATE INDEX audit_log_at ON audit_log (at);

-- Loggen kan ikke endres i ettertid
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log kan ikke endres');
END;
