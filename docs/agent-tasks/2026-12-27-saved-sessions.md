# Saved sessions

Tool: Claude Code, outside Air. Started from a terminal, because Air is not installed on this computer yet.

Asked: Task 14. Save a finished session in D1 from what the room itself stored, asked for with the coach's key. Hide everything but the round until a visitor locks an answer. Delete for real, from the database and the room.

Raw result: `git show e21cbd0`, as the agent wrote it. `server/src/sessions.ts` answers the web requests, and `server/migrations/0001_sessions.sql` makes the tables. `contracts/src/types.ts` is not changed.

Checked: 17 new tests. A leak planted in the database was caught first. Then twelve faults were planted in copies of the server, one at a time, and each was caught: a first reply that is not trimmed, any key saves, any key deletes, an unfinished room saves, a room that is not emptied, extra fields that pass, a save that does not wait its turn, a visitor key that opens every session, a delete key kept in plain, a new session for every save, visitors that are never trimmed, and a drawing nobody checks. A script also played one room to its end on a local copy, saved it, opened it as a stranger, answered, deleted it and read back nothing.

Failed on the way: the first test for a save and a delete at the same moment passed without the protection it was meant to test. The planted fault showed that. The test now makes the save slow, and it fails without the protection.

Not done: not tried on the live link. No screen uses it yet. The attack file was not run in an IDE.

Known: Cloudflare keeps 7 days of history of a D1 database on the free plan, and it cannot be turned off. The owner of the account could bring a deleted session back in that time. The coach's own words are saved as typed, so a name typed there would be saved.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: d55db11, e21cbd0, cf9e8a5, 98b5fba
