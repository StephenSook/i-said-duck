# A new room that does not open no longer costs the coach the old one

Tool: Claude Code, outside Air. The session was started from a terminal.

Asked: while reading pull request 139, look at what the website shows when the server refuses a new room.

**What was wrong**
- When a new room did not open, a practice room opened instead and the page forgot the live room that the coach already had.
- That practice page had no way to try again.

**What changed**
- Only a new live room replaces the old one. The practice page has "Try again" and "Go back to your room".
- When the server allows no more new rooms for now, the page says to wait one minute.

**Checked**
- The new live test failed on the old code: the coach page no longer offered the first room. It passes now, also with storage blocked.
- `pnpm check`, and the refused room tests at laptop and phone size.

**After a second reading.** Codex found six faults, and all were fixed. The main one: a slow answer to "Try again" could still replace the old room after the coach had gone back to it.

**Not checked:** the real limit from pull request 139. No person has reviewed the code.

Commits: faa5bf981729, 3baa80fcb889
