# The robot starts more often

Tool: Claude Code, outside Air. Air is not installed on this computer yet.

Asked, from Pravin: a few more start times each hour for the live robot and its watcher, away from the full hour. Runs must not overlap, one missed start must not raise the alarm, and no new key.

**Why.** In the first 15 hours on main, GitHub's own timer started the robot once and the watcher once. The other hourly runs were started from outside with Stephen's account.

**What changed.** The robot starts at 8, 28 and 48 minutes past, and the watcher at 23 and 43. It was once an hour each, at 17 and 47. All times are GitHub's plan, and it can still start late or skip.

**No overlap.** A robot run may take 15 minutes at most and starts are 20 apart. The watcher starts when the longest robot run is over, and ends before the next. If GitHub is late, the run waits for the one before it, because each workflow already allows only one at a time. Real runs take one to three minutes.

**The alarm** did not change: it rings after three hours with no finished run. That is nine planned starts now, and one of them is enough.

**Tests** read both files: the minutes, the gaps against the time limits, one run at a time, one secret and no other, and the alarm with one start missed and with all but one missed.

**Planted faults:** 8, each caught, then removed.

**Not known:** whether GitHub will skip fewer. Timed starts only run from main, so nobody can see that before the merge. The run from outside comes near the full hour, so it stays clear of these.

This branch also has the time limit commit from pull request 69, for the 700-room sweep on Windows.

Commits: af9d0a16be9b, 8cb94b13cee8
