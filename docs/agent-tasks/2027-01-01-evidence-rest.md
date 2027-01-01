# Circle counts, missing results and practice rounds

I worked outside Air because this task ran in Codex in the public repo copy.

## Request and changes

- Show when changing the circle changes the answer. The old warning named the size outside "How sure is this". The build kept only the verdict. It now sends each changed count with its own dates. A guess or opening later matches unlocks the sentence. Older files can still give a warning without a count. Hiding dates leaves the new counts out.
- Say which results a season leaves out. Missing rows get a short line. A supplied zero stays zero. Older scores still show without a list of picks.
- Refuse practice scenes if one arrow wins them all. The build checks each seat's walk to each named place and level, leaving right away, with or without a Drone. Only a sure win on a walk that fits the time counts. The refusal names the public scenes. Packing and pushing keep the existing one-in-three miss rule.

## Checks

All examples were made up (`madeUp: true`). I changed no saved season data.

- Tests first. On the old code I saw missing circle counts and missing notices. The build wrote both scenes despite a winning arrow. The new tests then passed.
- The bundled practice passed on Pondside, Rooftops and Courtyard. The test pair set to go around failed as intended. The same walk to Gate won solo-1 and solo-2. A mixed set kept both approved goals.
- 335 web tests and 121 Python tests passed. The clips test printed React title warnings. Another 64 packing tests and 4 Python build tests passed in a nested copy. Their guards refused temporary inputs or outputs inside the tested repo, so I kept the copy and its scratch folder side by side in this workspace.
- Node 24. Build, types, lint, Ruff checks and formatting passed. Standalone checks passed for words, look, facts, test routes, scenes, leaks and size. Git found no whitespace errors.

## Not checked

The sandbox blocked the tsx pipe in `pnpm check` and the Playwright preview on port 4391. Both approval requests failed. The full suite did not finish. Playwright listed 9 tests in `depth.spec.ts`. None ran. Keyboard use, reduced motion, button size and layout at 320, 390, 768 and 1366 pixels remain unchecked. The practice check covers saved walks, not freehand paths or delayed starts.

## After the task

Claude Code read every line. The short line that an answer changes with the circle had moved into a closed part. It is back beside the verdict, and the counts stay inside. A season without single rounds no longer carries the second counts.

Commits: d74c03150007, 10f93c52e8cb
