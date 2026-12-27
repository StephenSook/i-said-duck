# Room fixes

Tool: Claude Code, outside Air. The work was started from a terminal.

Asked: fix the two things Stephen's review of the live room found, with a failing test first.

Raw result: `git show b3c5483` and `git show 59fc91c`, as the agent wrote them.

Failed on the way: the first version of the comparison test hit the room's own speed limit, so it failed on the old code and on the new code. It now opens a fresh page for each round. The first saved-scene test only caught a crash, not a changed reading, and was tightened.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: b3c5483, 59fc91c
