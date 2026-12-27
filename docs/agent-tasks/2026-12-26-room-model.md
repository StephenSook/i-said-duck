# Room model

Tool: Claude Code, outside Air. WebStorm and Air were not installed on this computer yet.

Asked: a TLA+ model of the room with four rules, and one planted bug for each rule.

Raw result: `git show 3f22e5a`, `git show e564e7e` and `git show b110a0d`, as the agent wrote them.

Failed on the way: the first model was too slow. The CI job then failed because seven runs shared one temp folder. Both are fixed.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 3f22e5a, e564e7e, b110a0d, 8ef5ee6, 739e5b9
