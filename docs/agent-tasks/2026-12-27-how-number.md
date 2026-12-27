# One number on "How it works"

Tool: JetBrains Air 3.3.0, from the command line (`air agents run codex`). Agent: Codex. It only saw made-up habits.

Asked: under "Is this habit real?", show how many of our made-up habits still held in the later matches, with the dates and the command that repeats the count. Work it out when the page is built, never type it in.

Raw result: `git show 4e118dd`, exactly as the agent left it.

Failed on the way: the agent's sandbox blocked local servers, so `pnpm check` stopped and the browser tests could not run. The agent said so and did not claim they passed.

Checked again by another agent (Claude Code), outside that sandbox: `pnpm check`, the command, and the browser tests.

Changed by Claude Code: the dates read "May 10, 2030" like on the other pages, not "2030-05-10". The row in the JetBrains log said "Outside Air", which was wrong.

A person changed or refused: nothing yet. No person has reviewed it.

A second task the same day, with the same tool and agent, added the two other counts on that page. Raw result: `git show 7ea6d35`. Two of its browser tests failed outside the sandbox, because they scrolled to the count and not to the command under it. The tests were changed, the page was not.

Commits: 4e118dd, 7ea6d35
