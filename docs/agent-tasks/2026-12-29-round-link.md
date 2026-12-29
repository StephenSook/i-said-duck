# One solo result in a link

I worked in Codex outside Air because this task came to the local repo copy.

## Request and changes

Share one finished solo practice in team chat without saving it on a server. Keep any practice open in the reader's tab.

- The card offers "Copy a link to this round" for made-up solo play only. Rooms, passing the device, recordings and match rounds have no button.
- The existing saved page uses `/saved?round#1.` followed by gzip bytes in URL-safe base64. Only the page marker precedes the fragment. The browser uses CompressionStream. The result omits room keys, guesses and drafts.
- The reader checks the full address against 8,000 characters before decoding. It cancels expansion above 128 KiB. It checks the packed result with the existing room and message parsers. A bad link shows one sentence and Start.
- The page shows each sentence and its arrows, then the card. Try it yourself opens the first sentence with empty seats. If the tab has an unfinished practice, the page says so and opens the try in another tab.
- Anyone with the link can read it. The static site still needs the version 1 reader and the matching made-up maps. No room or saved-session service is needed.

## Measured lengths

I ran `pnpm test web/src/local/roundLink.test.ts --reporter=verbose --silent=false` with Node 24. Each URL included `https://duck.example`. Each pair used both wordings, five seat routes per try, fresh seals and a card. All inputs were practice examples marked `madeUp: true`. The seal, address and drawings can change the length.

| Map | First pair, characters | Second pair, characters |
| --- | ---: | ---: |
| Pondside | 1,746 | 1,738 |
| Rooftops | 1,761 | 1,782 |
| Courtyard | 1,813 | 1,813 |

## Checks

- Test first. The new card test failed on the old code because the copy button was missing. All 12 round-link tests then passed. They include all six pairs, a single try, private rounds, damaged links, the growth limit, escaped text and a separate draft.
- `pnpm test` passed 1,703 tests with one skip. The three backup tests also passed separately.
- Type checks, lint and the static build passed. Direct checks for size, facts, look, scenes, wording and leaks passed. The build included the saved page and round-link code.
- The sandbox blocked a tsx pipe during `pnpm check`. I ran the affected scripts with `node --import tsx`. The separate server suite could not start its local workers.
- Playwright listed six tests. The sandbox blocked the preview on port 4391. The approval requests failed. I did not run the browser tests or check the clipboard, keyboard, reduced motion or layout at 320, 390, 768 and 1366 pixels in a browser.
- `pnpm backup:build` requires a clean tree. It stopped before packaging. I left the changes uncommitted as requested. I did not deploy or test a hosted backup.

## After the agent

Claude Code read every changed line and kept the code as it was. The new browser tests ran at three sizes and passed: 6 of 6. The access and large text tests passed: 156 of 156.

**Not checked:** A link sent through a real team chat. Some chats cut long links.

A review bot found two faults on GitHub. The link was offered for a season that comes from the server, where it could not open again. And the card said "Answers from seats" although one person drew them all. The button is hidden there now, and the card says "Answers from one person".

The first fix then broke the link with no connection, because its code came down late. A test on GitHub caught it. The code comes with the practice step again.

Commits: e3f8d7206dfc, 31a195415243, 54479c75df20
