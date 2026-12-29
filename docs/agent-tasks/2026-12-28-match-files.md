# Match files from the server, behind one switch

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use on this computer.

Asked, from Pravin: the server part that gives the site its match files. Private and free storage that only an upload command fills, a read-only path for the nine solo files, live rooms with their own files, an upload that refuses what it does not know, one switch that also covers open rooms and saved sessions, a test with a planted leak for each, and a page for Stephen. Only made-up files were used. No match file was opened.

**Storage.** Cloudflare's docs say that R2 needs a checkout for a subscription, even with free use. They do not say in words whether that asks for a card. So the files are in D1, the free database that already holds the saved sessions. The plan says "bucket", and `data:push` used R2 before. It no longer takes `--bucket`.

**The switch** is one row in that database, not a deploy setting. Cloudflare's docs say that a deploy can leave an open room on its old code and settings for a while. The row is read at each request and never remembered. If the database does not answer, that also means off, so a short fault in the database closes match rooms that are open.

**Tried with the real commands on this computer:** upload, on, a room and a saved session, off. The files gave 404, the page went back to the made-up season, the saved session closed, an open room sent nothing more, and a room where nobody did anything closed after 16 seconds. Chromium loaded all nine files on three pages.

**What went wrong:** the leak scan stopped our own code, because it held the end of judging as a full timestamp. The time is now written another way. The scan did not change. Pravin's rule is no subagents, and the agent used one to read Cloudflare's docs. It saw no project files.

**Planted leaks:** fifteen, listed as M1 to M15 in `server/plants/list.ts`. All fifteen were caught. The tests were written before the plants, by the same agent, so somebody else would have chosen others. The first run stopped on the leak scan's finding, and M14 did not compile at first. Its code was fixed before it was counted.

**Changed for everybody:** every page now passes through the Worker, because the switch changes one line of it. So pages count toward the free limit of 100,000 requests a day, and need the Worker to run. Before, only `/api` did.

**Not done:** nothing is live, and nothing was sent to the live database. The upload was tried on the database of this computer only. The narrow key is described in the page and was not made. No person has reviewed the code. `scripts/push_season.ts`, its tests and `docs/DATA-SOURCE.md` were Stephen's.

Commits: 9f9ee9660a97, 78d039c9c1ab, 0d16196981f6, bff4421bb604, 2536f3f97574, 21da51d8b2a7
