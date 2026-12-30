-- Which upload a saved match session was played on. Its maps come from there, also after a newer upload. Older sessions have none and use the upload in use.
ALTER TABLE sessions ADD COLUMN match_version TEXT;
