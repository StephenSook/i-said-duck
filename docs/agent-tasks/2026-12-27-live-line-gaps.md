# Five gaps in the live line

Tool: Claude Code, outside Air. Started from a terminal, because Air is not installed on this computer yet.

Asked: the five notes Stephen left on pull request 37. A lock sent while the line is closing, a welcome with no view, a room that expired while a phone was away, tries after `close()`, and words split differently by the room and the pages.

Raw result: `git show 55a0cc0`, `git show ee96f7c`, `git show f157874`, `git show de42c84` and `git show c85b8ff`, as the agent wrote them.

Changed: `send` says false when nothing went out. A join waits 5 seconds for its first view. A closed room takes the socket and closes it with 4004. A page that closes gets no new tries. `contracts/src/words.ts` splits a sentence for the room and for every page.

Found: browsers do not split Japanese, Chinese and Thai the same way. Of 11 made-up sentences, Firefox split 4 differently from Chromium, WebKit and the room server. So the room does not split those again. It checks that the tapped word is a piece of the sentence. The words that decide a repeat round use no dictionary, so they are the same everywhere.

Checked: each new test for the line and the socket failed first. Three faults planted in the words were caught. A real room was left to expire on a local server, with its life cut to 12 seconds. With the old server, Chromium, Firefox and WebKit kept trying. With the new one, each page said that the room has closed, after one socket. The live round in `web/e2e/live.spec.ts` passed. One line in it had to change, because it expected `Go` and `around` as two buttons.

Failed on the way: two of the new tests were wrong at first. One opened a line that was already closed, and one hit the room's own speed limit.

Found in review: Greptile saw that a long chain of joined words made a button the room would refuse. The coach is now told before the words go out, as in a practice room.

Not done: a lock that was sent, but whose line died before the room saved it, is still lost. The change belongs in `web/src/local/link.ts`, which is Stephen's. It was tried in a copy and worked. Not tried on the live link or on a real phone.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 55a0cc0, ee96f7c, f157874, de42c84, c85b8ff, 20bffd9
