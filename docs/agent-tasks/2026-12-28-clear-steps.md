# Clear steps for a first visit

I worked outside Air because this task ran in Codex in a copy of the repo.

## Asked

Make the first round clear to someone new. Fix the judges page and the four small display faults. Keep the first download at or below its old size.

## Changed

- Fixed choices read as text. The map names the ability and shows its round count. The dated note drops patches on this page only. "Play the example" follows Draw.
- The guide sits above the map. "Stay here" sits with the place list. The hand turns to fit. The map draws other dots over the "You" tag.
- The two reasons explain what the words meant to the player and what the player chose. The same word and reason go to the room.
- When there is nothing to write, the button and page say "Finish with these words". The form, card, big screen and player screen share the day-before reminder.
- An open card says who has the job once. Each seat gets its move or its missing or refused answer. Old notes keep their warning. "Do they still do this?" introduces the counts. Copy is the main action. The seal uses the coach's name for the answers.
- The judges page gives the Air or Junie count once at the top. All records remain. The open item says most work ran outside JetBrains tools.
- The third jumper uses the other blue at night. The Draw button has smaller corners when it wraps. Table headings use the text colour. Side by side drops the lone "Demonstration."
- The examples are marked `madeUp: true`. I changed web expectations for open cards and left the shared phone examples alone.

## Checks

- Tests first. The old code failed 12 focused cases. Extra tests caught the palm over a dot, a menu between Draw and Play, and an open job missing from old notes. They now pass.
- `pnpm test --maxWorkers=4 --reporter=dot` passed 1,416 tests in 110 files with one skip. Typecheck, lint, art, build and `git diff --check` passed.
- `pnpm check` stopped when the sandbox denied the tsx pipe. The judges update ran with `node --import tsx scripts/judges.ts --write`. The words, facts, look, scenes, leak and size checks passed with the same loader. Facts still lists 19 manual comparisons and 7 pending items.
- The first button needed 149,548 bytes, down from 149,577. The limit stays at 150,000.
- Browser tests changed for the opening, order and layout in `access`, `alone`, `opening`, `real-map`, `reading` and `more-maps`. The judge count changed places in `judges`.
- Updated the last step or card in `kept`, `live`, `look`, `look-rules`, `one-arrow`, `practice`, `recovery`, `reveal`, `same-answers` and `together-reload`, plus `help.ts`, `walk.ts`, `pictures/steps.ts` and `robot/crawl.ts`. The double press walk in `states.spec.ts` covers both endings and the moved buttons.

## Not checked

Playwright listed 1,503 tests in 49 files. No browser tests ran. The sandbox denied the preview on port 4391 and the separate server test workers could not open local ports. Approval requests failed. Layout at 320, 390, 768 and 1366 wide, large text, keyboard, touch and reduced motion still need browser checks. No deployment or commit.

## After the agent

Claude Code read the change and took the pictures of all 152 states. They showed a title that lay on itself on a phone. The map label had lost half of its count, so it says 30 of 50 again. One test had accepted that the phones say something else. The next task gives the phones the same words.

Commits: 4af2d533cb61
