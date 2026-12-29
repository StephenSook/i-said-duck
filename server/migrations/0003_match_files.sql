-- Match files. The site build never holds them. Only `pnpm data:push` fills this, and a deploy only adds tables, so it never empties them.
-- `solo/...` names may be read by anybody while the switch is on. `rooms` is read by live rooms only and has no address.
CREATE TABLE match_files (
  version TEXT NOT NULL,
  name TEXT NOT NULL,
  n INTEGER NOT NULL,
  body TEXT NOT NULL, -- one part of the file, because one SQL statement may hold 100 KB at most
  PRIMARY KEY (version, name, n)
) STRICT;
-- DATA_MODE is the switch. Only the exact word `match` turns match files on. MATCH_VERSION says which upload is in use.
CREATE TABLE settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
-- 1 for a session that came from a match room, so the switch closes it too.
ALTER TABLE sessions ADD COLUMN from_match INTEGER NOT NULL DEFAULT 0;
