# The coach has the last word

I worked outside Air because Stephen asked me to work in this public repo copy in Codex.

The task was to let the coach correct one result in solo or browser practice. All examples use `madeUp: true`.

## What changed

- "I read it differently" sits below the picture. The coach picks one seat, two or more seats, nobody, or "I cannot tell". Only the first two ask which seats. Only seats that answered appear.
- Cancel or Escape drops the draft. "Use our reading" removes the correction. A new round starts with the program's reading.
- The title and spot follow the coach. The page names other seats whose paths went through the spot. It credits the coach and gives the original reading in one line.
- The comparison, last line, card, copy, picture, print and saved result use the same choice. Practice screens in this browser get the change together.
- A correction says who cleared the spot. It gives no time for the clear. Replay keeps the drawn paths and their times. It drops the program's claim about how long the spot stayed open.
- "Nobody" answers the clear question. A team plan still needs evidence that everyone went around or saved their abilities. "I cannot tell" gives no score or job.
- The local save keeps the choice beside the original reading. Arrows, answers, marked goals and the seal stay intact. Old saves open without the field. The session's `coachReads` counts saves of a choice, including "I cannot tell". Cancel and undo add nothing. The count stays in this browser.
- Live rooms and recorded groups have no button. The local room also rejects a correction to a recorded round.

## What live rooms would need

Add `coachReading?: Seat[] | 'unsure'` to `Shown` for each revealed and saved round, including `now`, `before` and `control`. Absence uses the original. An empty array means nobody. One seat means one clear. Two to five seats mean several clears.

Add this client message. A null choice removes the field.

```ts
{ type: 'coach-reading', roundId: string, coachReading: Seat[] | 'unsure' | null }
```

1. Check the connection belongs to this room's coach. Reject players, spectators and recorded groups.
2. Require the current round ID, the revealed phase and at least one accepted answer. Reject changes after the next round starts or the card is finished.
3. Validate the exact message shape. Accept only the choices above. Require distinct integer seats from 1 to 5 with accepted answers. Reject extra fields and a supplied verdict.
4. Store only the correction on that round. Keep the original reading, seal, words, goals, reasons and answers. Recompute the result and check the card against it. An unsure reading cannot assign a job.
5. Save before sending each screen its updated view. Restore the same choice after reconnect and in saved sessions. Keep the browser count out of the contract.

## Phones

Neither app changed. Both iOS and Android need the local round field, old-save support, the coach form and undo. Use the host's choice in nearby rooms. Keep recorded groups read-only. Update the map, replay, comparison, player instructions, card and exports together. Test with VoiceOver on iOS and TalkBack on Android. Wait for server support before offering live edits.

## Checks I ran

- Test first. All six new focused cases failed on the old code. The room had no correction action and the local coach had no button. The new tests then passed. Later tests caught stale table timing, a plan label and a message that called an unsure result a miss. Those passed after fixes.
- The no-clash sweep covers all four choices. It checks the rendered results, seat views, comparison, card and copy, plus text drawn on a mock canvas. It checks the seal, reload, undo, a new round, old saves and the live and recorded restrictions. The practice host test checks save order, reopening and undo.
- `pnpm test --reporter=dot` passed 1,339 tests in 105 files with one skipped. Typecheck, lint, build, art, leak scan, size and `git diff --check` passed. The fact, look, word and scene scripts passed separately with `node --import tsx`. The fact report still lists human comparisons and missing items.

## What I could not check

- `pnpm check` stopped when the sandbox denied a local pipe for tsx in the fact check. `pnpm check:server` could not start its local workers. No server tests ran.
- After the build, `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line coach-reads.spec.ts whole-recording.spec.ts` stopped before any tests ran. The sandbox denied the preview server permission to listen on 127.0.0.1. Approval requests for all three blocked commands returned "approval request failed".
- Playwright listed 12 cases. The keyboard tests use reduced motion at 320 and 1366 px and check fit at 390 and 768 px too. Browser layout, touch, actual keyboard use, screen reader output, downloaded image pixels and print pagination remain unverified.

## After the agent

- Claude Code read every line and kept the code. It ran the whole browser suite. The only failures came from the guard that wants a double press test for every new button, so those tests were added.
- It looked at the form and the corrected result at 390 and 1366 wide.
- No coach has used it yet.

Commits: d74d5e88e23e 77152bdefc53
