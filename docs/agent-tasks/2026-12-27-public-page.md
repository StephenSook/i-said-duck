# Public page

Asked: Prepare the site for sharing. Use one optional address, keep the search setting, make a picture and icons, and explain privacy on every route.

Changed: The build reads `web/site.json`. The address is still null. The page always has a coach description and basic Open Graph tags. A public address adds the canonical link, full picture and page addresses and a large Twitter card. The robots line is unchanged.

`pnpm share:picture` uses Playwright, the title font, `hero-wire.svg` and `duck.svg`. The manifest is in the tree. The script writes it again with the four PNGs. The image tests check the PNG headers and sizes, including the share file byte limit.

The footer and the end of `/how` link to `/privacy`. The page uses the same layout as `/how`. Added it to the browser, phone, look and robot walks. The robot checks local routes without following GitHub links.

Privacy sources: `web/src/local` and `web/src/net/dial.ts` for tab storage, links and live messages, `web/src/draw/hints.ts` and `web/src/ui/SaveSession.tsx` for longer storage, `server/src/room.ts`, `rules.ts` and `sessions.ts` for room life, access and deletion. The 7-day history is in `2026-12-27-saved-sessions.md`. Checked the iOS join screen and RoomLine, Android manifest, LivePages and LiveRoom. The facts check did not ask for additions.

## Checks

- Test first: all five new unit tests failed before implementation. The tag module and images were missing. All three address tests now pass. The two image tests still fail because Chromium could not start.
- Node 24: built with null and checked for no absolute address. Built with a test HTTPS address and checked the full tags. A trailing slash stopped the build with the site.json instruction. Restored null and rebuilt.
- `pnpm check` stopped at a denied tsx pipe. `pnpm typecheck`, `pnpm lint` and `pnpm build` passed. Ran the facts, words, look, size and leak scripts directly with `node --import tsx`. They passed. `pnpm test`: 747 passed, 1 skipped, 2 missing-image failures. Counted 146 words from the privacy source, 217 including common desktop text.
- Playwright listed six new cases. The preview port was denied. `pnpm share:picture` stopped at Chromium startup. Outside-sandbox approval requests failed. No browser stayed open.

## Not checked

Run `pnpm share:picture` and inspect the picture, margins and icons. Then run `pnpm check` and `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line public-page.spec.ts`. Keyboard, motion, layout, robot and actual phones remain untested. No live site or external link was opened. No commit or deploy.

## For Pravin

No change needed in `server/_headers` or `scripts/check_live.ts`. The site already sends page requests to the app. I found no separate phone doorway route list in this copy. If one lives elsewhere, allow `/privacy` alongside `/how` and serve `/share.png`, `/apple-touch-icon.png`, `/site.webmanifest`, `/icon-192.png` and `/icon-512.png`.

## After the agent

JetBrains Air started this task from the command line. The agent did not know that, so the lines above that say otherwise are wrong.

Claude Code made the pictures and ran the browser tests that the sandbox had blocked. 854 passed and 4 failed, for two real faults:

- A drawn figure covered the last lines of the privacy page between 768 and 1024 wide. They have room now.
- The big name at the end of the story took the clicks meant for the Privacy link under it. A mouse could not open the page from there. Fixed, and a test clicks it.

The second link to the page on `/how` is gone, because every page has one at the bottom. No person has reviewed it.

Commits: 208bd6fedf8b
