# A limit on how many rooms one connection can open

Replaced on January 1, 2027, before it was ever live. See 2027-01-01-room-limit.md.

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use in this session.

Asked, from Pravin: point 5 of issue 83. It must never stop a normal practice, limits opening only, says when to try again, lets rooms open when it cannot be checked, and stores no address.

**What changed**
- 40 rooms in 60 seconds for one internet address, counted by Cloudflare's rate limit binding in each of its locations. Addresses of the newer kind (IPv6) are counted by their first half.
- Joining, playing and saving are not counted.

**Checked**
- The tests failed first, because the limit was not there.
- Planted and caught: no limit, joining counted, one counter for everybody, closed when it cannot be checked, closed with no address, the address in the log, the address kept with the room, each newer address alone, no time to try again, a tighter number.
- Browser tests on a local server: the broken visitor lock walk fails, as it does on main. The twenty rooms test passed.

**Not checked:** the limit on the real site, and whether the free plan has this binding. The website does not show the message yet. No person has reviewed the code.

Commits: cfc863e6dfb9
