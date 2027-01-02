# A daily limit on new rooms, counted by our own counter

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use in this session.

Asked, from Pravin: keep one person from using up the free daily limits while judges are testing. This replaces the limiter in 2026-12-30-room-limit.md, which let one address open 40 rooms a minute.

**The sum. It is an estimate.** Cloudflare's free limits were read on January 1, 2027. They start again at midnight UTC. All rooms and files in the count are made up (`madeUp: true`).

| Free limit for one day | Limit | A room with two rounds | The longest room, six rounds | Rooms in a day |
|---|---|---|---|---|
| Rows the rooms write | 100,000 | 107 | 263 | **934, or 380 of the longest** |
| Requests to our code | 100,000 | 80 | 80 | 1,250 |
| Requests to the rooms | 100,000 | 63 | 139 | 1,587, or 719 of the longest |
| Rows the database writes | 100,000 | 12 | 12 | 8,333 |

- **Rows of rooms run out first.** They were counted in a local test that plays whole rooms with seven screens (`server/test/cost.test.ts`). Each save writes two rows: the room and its alarm.
- A page load is 10 requests while match files show for everyone: one question and nine files. That was counted in a real browser on a local server. So solo visits meet the limit on requests first, at about **10,000 visits a day** with no rooms at all.
- The 80 requests of a room are added up, not counted: seven pages of 10, seven lines, open, save and delete. The count in the browser stopped after six of the seven pages.
- Requests to the rooms count every message as one. Cloudflare bills 20 messages as one, and does not say if the free limit does too.
- 330 rooms take 26,400 requests. The other pages of the robot take about 2,200, which is a guess. That leaves room for about **7,100 solo visits** on the same day.
- Not counted: how long a room is awake. An earlier test on this computer showed that an idle room sleeps.

**What changed**
- `Counter` in `server/src/limit.ts` is one Durable Object for the whole site. It writes one row for each new room.
- **80 rooms a day from one internet address.** That is a new room every ten minutes for more than 13 hours, so a college team, or a few teams on one address, are fine. Two runs of the 20 rooms take 40. All 72 daily starts of the robot fit, even from one address. One address can take at most a quarter of the rooms of a day.
- **330 rooms a day on the whole site.** If every one was the longest room, they would write 87% of the free rows. The rest is for rooms that were opened the day before. On the robot's worst day, and with one address that takes all 80, 106 rooms are left.
- Past either number the answer is 429, with the seconds until midnight UTC. Joining, playing and saving never ask the counter.
- The counter keeps a hash of the address, made with a secret that is new each day. Both are deleted at midnight UTC. IPv6 addresses are counted by their first half.
- If the counter breaks, or does not answer in 2 seconds, the room opens.
- A server on your own computer is not counted.

**Checked**
- All ten tests failed first, because the counter was not there.
- 20 planted faults were caught, each by the test for its rule. In the first round one test failed for faults that were not its own. It sent messages faster than a room takes them, and its sentences did not hold the word that players tapped. Fixed, it counted 263 rows and not 213, so the site number went from 400 to 330. Then all 20 were planted again.

**What it does not do**
- **A person with a program can still use up a free limit.** A refused request is still a request, so 100,000 of them to any address of ours use up the day. This counter does not see them.
- It counts rooms. It does not read what Cloudflare has counted, and it does not see solo visits.
- Cloudflare can restore the storage of a Durable Object for 30 days. So the owner of the account could bring back a day's hashes and their secret in that time.
- Cloudflare does not roll back past a new kind of Durable Object. So if the first deploy with this fails its live check, `pnpm deploy` cannot go back by itself.

**Not checked:** the live site. The website still says "Wait one minute, then try again." for this answer. That sentence is in Stephen's file. No person has reviewed the code.

Commits: f1dc4de927ed

## Added the same day: a cap on saves in one room

Asked, from Pravin: one open room must not be able to save for ever.

- The longest honest room in `server/test/cap.test.ts` saved **414 times**: every habit picked, six rounds, in each round a new code for every seat with one lost line each, six taps a player, a guess each and three corrections by the coach.
- **The cap is 1,500 saves**, 3.6 times that. At the cap the room refuses a second pick, a changed word, a correction, a new seat code and a second key for a taken seat. It says "This room has made all the changes it can. Open a new room."
- A first lock, word and guess, the reveal, the next round, finishing, saving the session and deleting still work. A word sent twice is now written once.
- The tests failed first. 18 planted faults were caught. In the first round one got through: the delete check looked at something that is always empty for a made-up room. The test was fixed and the fault planted again. The push hook then stopped two older tests: the count was part of the room's record, and they compare that record. The count is now kept beside it, and a test checks that it stays after the room sleeps.

**The sum again. It is an estimate.** A save writes two rows. After the cap only first changes are left, about 130 at most. So one room can write about 3,260 rows.

| 330 rooms | Rows in a day | Share of the 100,000 free rows |
|---|---|---|
| Honest rooms, the longest without changed seats | 86,800 | 87% |
| Honest rooms, each like the 414 saves above | about 274,000 | 2.7 times |
| Every room driven to the cap by a program | about 1,080,000 | 11 times |

**The worst case is past the free writes. The numbers stay until Pravin chooses.** About 31 rooms at the cap use up a day, and one address may open 80. Without the cap one room was enough. No cap of at least three times the honest room lets 330 rooms fit: that would take 135 saves a room.

Not capped: a match room also writes a row when a screen connects and every 30 seconds while one is connected. Only a browser with the judge link can open one.

**Solo when the requests are used up.** A test in `web/e2e/outage.spec.ts` answers every `/api` and `/solo` address with 429. Solo, the example, the page for judges and a practice room in one browser still finish. A planted fault in the first page made it fail. This is a local test. Cloudflare's pages say that plain files are still sent, and it was not tried on the live site.


Commits for this part: 1d8323fa97dc, 06e3ea2cef2b
