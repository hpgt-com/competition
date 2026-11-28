-- Loggen kan ikke endres, med ett unntak: når personopplysningene slettes etter fristen i innstillingene, byttes
-- e-postadressene i «actor» ut med «(slettet)». Ingenting annet i raden kan endres.
DROP TRIGGER audit_log_no_update;

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
WHEN NOT (
  NEW.actor = '(slettet)' AND NEW.id = OLD.id AND NEW.at = OLD.at AND NEW.action = OLD.action
  AND NEW.subject IS OLD.subject AND NEW.details IS OLD.details
)
BEGIN
  SELECT RAISE(ABORT, 'audit_log kan ikke endres');
END;
