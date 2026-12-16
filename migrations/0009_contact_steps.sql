-- Hakene i Admin → Kontakter: når logoen kom, når premien ble avtalt og når den kom. Tom betyr ikke krysset av.
-- «Spurt» og «Svar» følger statusen og datoene fra 0008.
ALTER TABLE contacts ADD COLUMN logo_at TEXT;
ALTER TABLE contacts ADD COLUMN prize_agreed_at TEXT;
ALTER TABLE contacts ADD COLUMN prize_received_at TEXT;
