# The practice loop and the room pages

Tool: Claude Code, outside Air. It worked in its own copy of the repo.

Asked: one person can play from the first press to the printed card, and a coach, five seats and a big screen can play in their own tabs. Nobody sees another arrow before the reveal.

Raw result: `git show 28af350cee` for the room, `git show 3cb016069f` for drawing and `git show 7bb42ead04` for the reveal, as the agent wrote them.

Failed on the way: a fully new sentence was called one change. Two people taking a few steps to the same wall counted as two plans. The replay clock ran past the entry too early. The big headline touched the text below. Two very quick filter picks lost the first one. All fixed, with tests.

Not done: a real phone cannot join yet, because the room lives in the coach's browser and needs the live server. The page says so. Nobody has tried it with a real phone or a screen reader. No person has checked the plan groups against real drawings.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 67a7bc3531, 28af350cee, 6a61f036de, 3cb016069f, 7bb42ead04, c8a7f04e81, 71e6be3f5e, 6fb2321ed9
