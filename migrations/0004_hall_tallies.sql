-- Stemmene fra salen per bidrag, lagret når avsløringen starter, så de overlever kvelden og kan publiseres.
-- manual = 1 når tallene er lagt inn for hånd (reserve hvis stemmingen på mobil svikter).
CREATE TABLE hall_tallies (
  category TEXT NOT NULL CHECK (category IN ('foto', 'film', 'reels')),
  entry_id TEXT NOT NULL REFERENCES entries (id),
  votes INTEGER NOT NULL,
  web_votes INTEGER NOT NULL,
  manual INTEGER NOT NULL DEFAULT 0 CHECK (manual IN (0, 1)),
  saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (category, entry_id)
);
