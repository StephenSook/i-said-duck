# The pages for judges, and a check on every claim

Tool: Claude Code, outside Air, in its own copy of the repo.

Asked: write JUDGES.md, AI_SHOWCASE.md and a new first screen for the README. Put every number, tool and promise on one list with its proof, and fail when a page says more than the list.

Raw result: `git show f2f3065`, `git show e0b67ee`, `git show 50e7c8c` and `git show 34a4239`, as the agent wrote them.

Failed on the way: the first list counted all agent records, so the next record would have broken it. It counts one day now.

Planted: a false number in JUDGES.md, and a changed score in `docs/METHOD.md`. Both were stopped, then removed.

Not done: the check knows if the proof holds the number. It does not know if the sentence is true. No person has compared the quoted words with the organisers' pages again.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: f2f3065, e0b67ee, 50e7c8c, 34a4239
