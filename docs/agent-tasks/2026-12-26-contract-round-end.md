# Contract: round end, old words, level of the spot

Tool: Claude Code, outside Air. The work was started from a terminal.

Asked: add the three contract answers Stephen approved, and update the parsers, example files and room to match.

Raw result: `git show 288861d` and `git show 1a290e2`, as the agent wrote them.

Failed on the way: the first try at the practice room fix matched two places and changed nothing, so that check run proved nothing. It was run again.

A person changed or refused: Pravin chose to put the three-line fix to Stephen's practice room in the same pull request. No person has reviewed the code yet. After main was merged in, three more of Stephen's files needed the new fields, in a commit of their own.

Commits: 288861d, 1a290e2, b476c2e57
