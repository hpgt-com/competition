-- Jury og internettstemming. Poeng og stemmer kan ikke endres etter at de er låst (AGENTS.md): triggerne under stopper
-- endringer i poengene til en gruppe som har levert. Låsen når perioden stenger (webTo), håndheves av Workeren.

CREATE TABLE jury_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  members TEXT NOT NULL DEFAULT '[]', -- JSON-liste med navn
  share_foto INTEGER NOT NULL DEFAULT 100 CHECK (share_foto BETWEEN 0 AND 100),
  share_film INTEGER NOT NULL DEFAULT 100 CHECK (share_film BETWEEN 0 AND 100),
  share_reels INTEGER NOT NULL DEFAULT 100 CHECK (share_reels BETWEEN 0 AND 100),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  delivered_at TEXT,
  delivered_by TEXT
);
CREATE INDEX jury_groups_email ON jury_groups (email);

CREATE TABLE jury_scores (
  group_id TEXT NOT NULL REFERENCES jury_groups (id),
  entry_id TEXT NOT NULL REFERENCES entries (id),
  c1 INTEGER CHECK (c1 BETWEEN 1 AND 10),
  c2 INTEGER CHECK (c2 BETWEEN 1 AND 10),
  c3 INTEGER CHECK (c3 BETWEEN 1 AND 10),
  c4 INTEGER CHECK (c4 BETWEEN 1 AND 10),
  reason TEXT NOT NULL DEFAULT '',
  inhabil INTEGER NOT NULL DEFAULT 0 CHECK (inhabil IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT NOT NULL,
  PRIMARY KEY (group_id, entry_id)
);

CREATE TRIGGER jury_scores_locked_insert BEFORE INSERT ON jury_scores
WHEN (SELECT delivered_at FROM jury_groups WHERE id = NEW.group_id) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Juryens poeng er levert og låst');
END;

CREATE TRIGGER jury_scores_locked_update BEFORE UPDATE ON jury_scores
WHEN (SELECT delivered_at FROM jury_groups WHERE id = OLD.group_id) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Juryens poeng er levert og låst');
END;

CREATE TRIGGER jury_scores_locked_delete BEFORE DELETE ON jury_scores
WHEN (SELECT delivered_at FROM jury_groups WHERE id = OLD.group_id) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Juryens poeng er levert og låst');
END;

-- En levering kan ikke angres
CREATE TRIGGER jury_groups_delivered BEFORE UPDATE OF delivered_at, delivered_by ON jury_groups
WHEN OLD.delivered_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Leveringen kan ikke endres');
END;

-- Én stemme per person og kategori. Kan endres til stemmingen stenger.
CREATE TABLE web_votes (
  user_id TEXT NOT NULL REFERENCES users (id),
  category TEXT NOT NULL CHECK (category IN ('foto', 'film', 'reels')),
  entry_id TEXT NOT NULL REFERENCES entries (id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, category)
);
CREATE INDEX web_votes_entry ON web_votes (entry_id);
