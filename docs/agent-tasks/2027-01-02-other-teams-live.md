# Other teams beside a habit that is still there

## Request and findings

A count alone does not say if a habit is special. In the live room the coach read how often a team still set something, but not how often other teams do. The line already said it when the habit was not clear.

## What changed

- When the habit is still there, the line in the live room also gives the count and the dates for other teams.
- When nobody counted other teams, the line leaves that part out.
- The sentence moved to `web/src/ui/habitLine.ts`. The first page does not need it, and GitHub measured that page 6 bytes over our limit.

## Checks

- A new test failed on the old code and passes on the new code.

Commits: 8c0647c074a2, 46df305b2623
