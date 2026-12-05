-- Administratorer som eierne har lagt til i admin (beslutning 0008). Eierne står i hemmeligheten ADMIN_OWNERS på
-- Workeren, ikke her. Tabellen er ikke med i sikkerhetskopien, så en gjenoppretting kan ikke gi noen tilgang tilbake.
CREATE TABLE admins (
  email TEXT PRIMARY KEY,
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  added_by TEXT NOT NULL
);
