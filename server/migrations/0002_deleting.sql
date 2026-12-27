-- A session that is being deleted. Its rows are gone already, so the link is closed. This stays until its room is empty too.
-- It lets the coach press delete again with the same key, and it stops a late save from bringing the session back.
CREATE TABLE deleting (
  id TEXT PRIMARY KEY,
  room TEXT NOT NULL,
  delete_key TEXT NOT NULL
) STRICT;
