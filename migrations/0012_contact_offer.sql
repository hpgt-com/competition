-- Hva en sponsor (eller annen kontakt) bidrar med, for eksempel «3 sekker og 3 bøker (264 euro)». Endringene logges.
ALTER TABLE contacts ADD COLUMN offer TEXT NOT NULL DEFAULT '';
