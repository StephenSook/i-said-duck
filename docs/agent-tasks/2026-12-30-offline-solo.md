# Play a solo round without internet

I worked outside Air because Stephen assigned this task to Codex in this repo copy.

## Request

After one visit, open the start page offline and play a made-up round (`madeUp: true`) through the card. Keep match files and private links out of Cache Storage.

## Changed

- The built site registers `/offline.js` at idle after React mounts. Browsers without an idle callback use a timer. Vite development pages skip registration.
- Vite lists the start page, hashed scripts, styles, art, fonts and the built sample. The worker fetches that list without credentials or redirects. It checks each file against the build and installs the set together.
- Only an exact GET on that list gets a response from the worker. The network goes first. Even an HTTP error stays visible. A failed connection can use this build's copy. Activation removes older solo copies.
- The worker leaves queries, room and seat links, saved sessions, judge links, `/solo/` and `/api/` alone. The existing season check selects the sample on an offline reopen. A served solo round already on screen gives way to the offline line.
- The backup gets the same worker because it copies the same static build and needs no room server. Both hosts set `Cache-Control: no-cache` on the worker. The page and repo header rules set no content security policy that blocks it.
- Build with `OFFLINE_SOLO=off` to ship a worker that takes over, deletes the solo caches and unregisters itself. A browser must get that update online.
- Playwright blocks workers by default so request stand-ins still see requests. Only `offline-solo.spec.ts` allows them. It lists every stored address, including after the judge switch serves nine made-up files.
- No package or limit changed. The privacy page still describes personal saves correctly. The new storage holds public build files.

## Checks

- I wrote the tests first. All eight new Vitest checks failed on the old code and passed after the changes. A later test planted an unrelated JSON file. It failed until I checked the source folder too.
- The tests run both emitted workers in Node with stand-ins for browser storage and the network. I also compared all 103 planned entries with the built files on disk. Every hash matched.
- `pnpm build`, `pnpm typecheck`, `pnpm lint` and `git diff --check` passed. `pnpm test` passed with 2,008 Vitest checks, one skipped, and 26 phone script checks.
- The size script measured 139,700 bytes before the first button on the old build and 139,830 after. The stricter limit stays at 140,000. Drawing used 19,701 bytes. Fonts used 46,956.
- `pnpm check` passed releases and art, then stopped at the facts check. The sandbox denied the local tsx socket. I ran the scripts with `node --import tsx`. Facts, words, look, scenes, test routes, size and the leak scan passed.

## Not checked

The sandbox denied local connections. Approval requests failed. The Cloudflare test workers could not start. Playwright listed nine cases but Vite could not listen on port 4391 before or after the change. I did not see a browser test fail or pass.

I could not verify a real offline reopen, browser Cache Storage, keyboard play, reduced motion, the four widths or slow-phone timing. The first visit must last until installation finishes. A browser can later clear its storage.

I checked the backup settings in tests. The backup command requires a clean commit, so I did not package it. I did not use real matches, deploy, check live headers or commit.

## After the agent

- The agent could not open a browser. We did, and nothing opened offline: the server marks files with `Vary: Origin`, so the stored scripts did not match. The worker now ignores that, because it holds only our own files.
- The brief asked for a plain message when somebody with match rounds goes offline. That would have taken an open round off the page. We took it out. A round that is open goes on, and a page that is opened offline shows made-up rounds.
- The worker asked for every file again on each visit. Now only the page itself is asked for again, because a file with a hash in its name never changes.
- The browser tests pass at three sizes: one visit, then a whole round offline by keyboard to the card. The worker stores 103 files, 718 KB compressed.
- The privacy page did not say that the browser keeps a copy of the site. Now it does.
- Every browser test ran at three sizes, and nothing failed.

Not checked: Safari and Firefox on a real device, and the live site.

Commits: 37f90ed23f8f, 183dc24820b1, 9fa2d70f1a89
