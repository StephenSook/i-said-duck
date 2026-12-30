# One rule with or without WebStorm

Junie wrote this from one job. Claude Code read it and changed it.

## Request

Our WebStorm project has a rule: a rate never stands without its count. Only a computer with WebStorm could check it. Make the same rule run on every pull request, from the same WebStorm profile.

## What Junie made

`scripts/ide_rule_plain.ts` takes its patterns from `.idea/inspectionProfiles/Project_Default.xml`. Both checks use the same six planted mistakes and four good lines. The test also reads every file in `web/src`.

## After the agent

- Two tests changed the working folder of the whole test run to swap one file. They now hand the changed text over.
- We ran `pnpm ide:rule` again. WebStorm caught 6 of 6 planted mistakes and found 0 in our own pages.
- The check looks only at the direct children of a page element. WebStorm looks deeper. The guide says so.

Commits: bef4ee1adf55, 592a5a791d3c
