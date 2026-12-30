-- The fingerprint of the judge link that a saved match session was made with. It closes when that link is replaced.
-- Sessions without one open only while the switch lets everybody in.
ALTER TABLE sessions ADD COLUMN match_key TEXT;
