# The "Try to cheat" page

Tool: Claude Code, outside Air. Pravin asked for it in a terminal. The Rust was built in Ubuntu on this Windows computer.

Asked: the page in Task 25. Six seats in one browser play one made-up round on the real `core/nearby` code, with a button for each cheat. After each, say what was tried, what stopped it and what the others see. Show one thing we cannot stop. A browser test presses every button, with a planted fault for each cheat.

Built: `core/cheat` runs the real `Coach` and `Phone` with the lines between them, a coach's device that lies and a phone that lies. `core/wasm/build.sh` builds it too, and CI checks the bytes. The page is `web/src/routes/Cheat.tsx`, at `/cheat`, with a link from "How it works".

Signing: the core signs at once and the browser's own signing answers later, so the page uses the test packages p256 and sha2. It says so in small print. No phone app builds `core/cheat`.

The planted faults: a test can set `window.duckUnchecked`, which takes out the one check that stops the pressed cheat. It changes only this made-up round on this page.

| Cheat | Check taken out | What the page then shows |
|---|---|---|
| Peek | a phone waits for three signatures before it opens | the coach holds 4 arrows while seat 5 draws |
| Change my arrow | an arrow must fit its lock | every other screen draws the new arrow |
| Make up a lock | each lock is signed by its own player | the phones sign, open and send their arrows |
| Drop out | three signatures are enough | no screen shows any arrow |

"Call an arrow late" is the one we cannot stop. It is in the plan's list.

Also planted: the page loaded with the first page. The test that the first page does not ask for it failed, and passed again when the plant was removed.

Not done: no person has reviewed the code. It was not tried on a real phone. The look walk visits `/cheat` and found nothing new at three sizes. On the slow phone the look rules imitate, the first button came in a median of about 2.2 seconds, one try took 2.6, and the first answer took about 5 seconds.

Commits: 97f91bb41db5, c7fd50ab3d5e, 20ab86478978, 5f0b4390b488
