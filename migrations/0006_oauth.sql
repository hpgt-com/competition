-- Innlogging med Google: tilstanden mellom utsendingen til Google og svaret (src/worker/oauth.js). Raden slettes når
-- svaret kommer, og gjelder i 10 minutter. Bare en hash av state lagres, som for innloggingslenkene.
CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  next TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL
);
