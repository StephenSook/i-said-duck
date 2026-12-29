# A link that the browser will not copy

Junie did this from the command line with its free model, Junie Lite. It used 142 calls and cost nothing.

## What we asked, word for word

> Three parts of the website are new since yesterday and nobody but their writer has used them:
> 1. /peek: try to see a teammate's answer before the coach shows it (web/src/routes/Peek.tsx).
> 2. "Copy a link to this round" on the last card, and the page that opens from that link (web/src/local/CopyRound.tsx, share.ts, roundLink.ts and RoundResult in web/src/routes/Saved.tsx).
> 3. The "Both" view on /habits, which draws our habits and theirs on one map (web/src/habits, look for bothTeams and "Close spots").
>
> Use them the way a person would who has only a keyboard, a 320 pixel wide phone, text at twice the size, a screen reader, or a page that was open for an hour. Read the code, then try your idea in a browser test. Pick the ONE fault that hurts a person most, and that you can prove with a test that fails today. Fix it. If you find more, list them with the file and line, and leave them alone. If you find none that you can prove, say so: that is a good answer too.
>
> `pnpm build`, then E2E_PORT=4573 pnpm exec playwright test -c web/playwright.config.ts --project=phone --workers=1 --reporter=line <file>
>
> Rules:
> - Work only in this folder. Read AGENTS.md first. Never touch server, contracts, core, spec, web/src/net or reader.
> - Test first. See the test fail for the right reason, then fix the cause, not the test. Never raise a limit or loosen a check.
> - Keep it small. Reuse the classes and helpers that are there. No new dependency. Plain English a ten-year-old can read. No em dashes, en dashes or curly quotes.
> - Do not commit. Do not start more than one browser worker.
> - Never say that something passed if you did not see it pass. End with: what was wrong, what you changed, which commands you ran and what they printed, and what you did not check.

## What Junie found

Some browsers do not let a page write to the clipboard. The page said so, and the person had no other way to get the link. Junie wrote a test that failed, then added a box with the link in it. The box takes the focus by keyboard and selects the whole link.

It found no second fault that it could prove. It said that it had not tried a screen reader on a real device, or a page that was open for an hour.

## After the agent

Claude Code kept the box. Junie had also made one test use a small phone's size on the laptop too, so the laptop was not tested any more. Claude Code put that back. The test passes at three sizes.

Commits: 1a4362196f4a, 48fb896a9e73
