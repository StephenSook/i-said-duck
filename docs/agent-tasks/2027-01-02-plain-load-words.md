# Two messages that told people the wrong thing

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use in this session.

Asked: say what happened in plain words when the counts come back damaged, and say when new rooms open again now that they are counted by the day.

**What changed**
- On the habits page a damaged file showed the browser's own error text. It now says "We could not read them."
- The coach page said "Wait one minute" when no more rooms could open. Rooms are now counted by the day, so it gives the time they open again on the reader's own clock.

**Checked**
- The two new browser tests for damaged counts failed first and showed the browser's error text. They pass on three screen sizes, and so does the changed test for the coach page.
- Six times in four time zones, with the day before and after the change of date.
- Greptile found that a page left open past the reset would ask for one more day. The time is now fixed when the limit is met, and the message ends with it.

**Not checked:** the limit on the live site.

Commits: 2373880264da, cb4b6b5a2a04
