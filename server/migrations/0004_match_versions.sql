-- Every version name that was ever used. `ready` is 1 only after the upload was checked, and 0 again for good once it is deleted.
CREATE TABLE match_versions (
  version TEXT PRIMARY KEY,
  ready INTEGER NOT NULL DEFAULT 0
) STRICT;
-- Uploads from before this table. Only the version in use was checked, because an upload names it last.
INSERT INTO match_versions (version, ready)
  SELECT DISTINCT version, version = coalesce((SELECT value FROM settings WHERE name = 'MATCH_VERSION'), '') FROM match_files;
