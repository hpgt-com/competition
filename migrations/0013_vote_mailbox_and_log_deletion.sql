-- Én stemme per postkasse i internettstemmingen: «kari+1@gmail.com» og «k.ari@gmail.com» er samme postkasse som
-- «kari@gmail.com» (mailboxKey i src/worker/auth.js). Stemmer fra før kolonnen fantes, har NULL og teller som før.
ALTER TABLE web_votes ADD COLUMN mailbox TEXT;
CREATE UNIQUE INDEX web_votes_mailbox ON web_votes (category, mailbox) WHERE mailbox IS NOT NULL;

-- Når personopplysningene slettes, byttes også e-postadressene i radene om administratorer ut. Der står adressen i
-- «subject» og «details». Alt annet i loggen kan fortsatt ikke endres.
DROP TRIGGER audit_log_no_update;

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
WHEN NOT (
  NEW.actor = '(slettet)' AND NEW.id = OLD.id AND NEW.at = OLD.at AND NEW.action = OLD.action
  AND (
    (NEW.subject IS OLD.subject AND NEW.details IS OLD.details)
    OR (
      OLD.action IN ('La til administrator', 'Endret tilgang', 'Fjernet administrator')
      AND NEW.subject = '(slettet)' AND NEW.details = '(slettet)'
    )
  )
)
BEGIN
  SELECT RAISE(ABORT, 'audit_log kan ikke endres');
END;
