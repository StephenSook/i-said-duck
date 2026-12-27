-- Saved sessions. No names, only seat numbers. Keys are kept as fingerprints, so this database opens nothing by itself.
-- `round` is all a visitor may see before answering. It sits apart from the arrows, so the first reply never reads them.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  room TEXT NOT NULL,
  delete_key TEXT NOT NULL,
  round TEXT NOT NULL,
  card TEXT NOT NULL,
  line TEXT NOT NULL,
  saved_at TEXT NOT NULL
) STRICT;
-- One row for each round, because one row may hold 2 MB at most.
CREATE TABLE session_rounds (
  session TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  n INTEGER NOT NULL,
  shown TEXT NOT NULL,
  PRIMARY KEY (session, n)
) STRICT;
CREATE TABLE session_visitors (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  session TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  draft TEXT NOT NULL
) STRICT;
CREATE INDEX session_visitors_by_session ON session_visitors (session, n);
