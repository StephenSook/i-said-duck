# How JetBrains Air connected the live room

**Codex in Air connected the live room** for the coach, all five seats and the big screen. A simulated phone kept its seat after a drop.

`pnpm check` needs `python3`. For browser tests, run `pnpm exec playwright install chromium` before `pnpm build && pnpm e2e:live`.

**Most work ran outside JetBrains tools.** The [log](docs/JETBRAINS-LOG.md) starts on Dec 26, 2026. Air or Junie ran **52 tasks**, all since Dec 27, 2026.

## Could a phone reconnect and keep its seat?

[Codex in JetBrains Air](docs/agent-tasks/2026-12-27-live-screens.md) built the screens. Claude Code built the [server](docs/agent-tasks/2026-12-26-live-room.md) outside Air.

In [`15ccccda2c0b`](https://github.com/StephenSook/i-said-duck/commit/15ccccda2c0b), `web/src/local/liveTicket.ts` requests rooms and checks invites. Phones join through `web/src/local/useSeat.ts`.

**Air's sandbox stops local servers.** Claude Code ran [Codex's test](web/e2e/live.spec.ts) in separate browser sessions on one Mac. Players saw only their own arrows until reveal. All 18 runs in three engines passed.

**What slipped through?** A bad room link stopped saying no room was open. Claude Code [fixed useSeat.ts](https://github.com/StephenSook/i-said-duck/commit/7f81292925d8). A script on a real iPhone found that swiping up to lock could redraw the arrow. [DrawPad.tsx](https://github.com/StephenSook/i-said-duck/commit/5207c4ab9a04) now requires a start near the player's dot.

No person has reviewed this task or played live on phones.

## The arrow reader missed its goal

**It agreed in 24 of 30. Our bar was 26, so it missed.** The marker was an AI agent, not a person. No person has checked the marks.

The same agent drew 40 made-up cases and marked each from its picture. Ten were for tuning. The other thirty were sealed, but the marker's first report gave away some answers. All were drawn, marked and scored on Dec 26, 2026. We left the reader unchanged from drawing to scoring.

We added words to two questions that the page does not have. We asked again. Four of the marker's answers changed. [First answers and method](docs/METHOD.md#does-the-reader-agree-with-somebody-who-only-sees-the-picture).

Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.

## Did our tests catch a leak?

On December 28, 2026, we tested the [first 30 planted privacy faults](server/plants/README.md). Our checks caught **17 of 30**. We fixed the checks, not the product. Then they caught all 30. The same agent chose the leaks and ran them. `pnpm leaks:plant` runs all 131 planted faults.

## What did JetBrains editors find in our project?

Claude Code opened it in three editors and pressed Run. PyCharm passed 47 tests and RustRover 185. WebStorm stopped three times. [We fixed each stop](docs/agent-tasks/2026-12-29-editors.md):

- A web test could not start. It now has [its own settings](web/vitest.config.ts).
- [Our attack requests](server/http/attack.http) had no address. All 12 now run from one click and on every pull request.
- An old Node failed in a strange place. It now stops with a plain message.

**We never show a rate without its count.** [Our WebStorm rule](.idea/inspectionProfiles/Project_Default.xml) marks one. `pnpm ide:rule` plants six mistakes, and WebStorm marks all 6. [Raw reports](docs/inspections/README.md). JetBrains [Qodana](.github/workflows/qodana.yml) reads our counting code and Android app on every pull request.

See **What attackers used nearby** on the [habit map](https://i-said-duck.stephensookra.workers.dev/habits).

## Feedback for JetBrains

- Please let Air run local tests on one computer.
- An agent does not know that Air started it. We corrected its [Outside Air entry](docs/agent-tasks/2026-12-27-how-number.md).
- Keep Junie's warnings. It reported its own failed tests and unsaved edits without prompting.

<details>
<summary>Air and Junie tasks before later fixes</summary>

Air ran Codex for 12 of them from the command line. On `/how`, 2 of the 8 browser tests failed. They missed the command under each count. We fixed the tests. We restyled Junie's labels and removed one from the player's own arrows.

| What we asked for | First commit | Code | Test |
|---|---|---|---|
| Labels for counted, drawn or answered facts | Junie [`6eca7d7`](https://github.com/StephenSook/i-said-duck/commit/6eca7d7) | `web/src/ui/source.ts` | `web/src/ui/source.test.tsx` |
| Made-up habits that held later | Air [`4e118dd`](https://github.com/StephenSook/i-said-duck/commit/4e118dd) | `web/src/habits/held.ts` | `web/src/habits/held.test.ts` |
| Reader agreement and screens checked for early peeks | Air [`7ea6d35`](https://github.com/StephenSook/i-said-duck/commit/7ea6d35) | `web/src/routes/More.tsx` | `web/src/local/peek-screens.test.ts` |
| Example rounds for each habit | Air [`764a4858613d`](https://github.com/StephenSook/i-said-duck/commit/764a4858613d) | `web/src/habits/say.ts` | `web/src/habits/examples.test.ts` |
| Arrow counts when one person fills every seat | Air [`0cd8b03197e1`](https://github.com/StephenSook/i-said-duck/commit/0cd8b03197e1) | `web/src/reveal/say.ts` | `web/src/reveal/say.test.ts` |
| Build version and editor run buttons | Air [`da8bb51d0bac`](https://github.com/StephenSook/i-said-duck/commit/da8bb51d0bac) | `web/build-id.ts` | `web/build-id.test.ts` |
| One command to check and pack a season | Air [`78c4722b3fc2`](https://github.com/StephenSook/i-said-duck/commit/78c4722b3fc2) | `scripts/pack_season.ts` | `scripts/pack_season.test.ts` |
| Consistent counts and ties without winners | Air [`04347901bac1`](https://github.com/StephenSook/i-said-duck/commit/04347901bac1) | `web/src/reveal/say.ts` | `web/src/reveal/say.test.ts` |
| Live coach, phones and big screen | Air [`15ccccda2c0b`](https://github.com/StephenSook/i-said-duck/commit/15ccccda2c0b) | `web/src/local/liveTicket.ts` | `web/e2e/live.spec.ts` |
| Saved rounds that hide answers until you draw | Air [`4d877b4bffbc`](https://github.com/StephenSook/i-said-duck/commit/4d877b4bffbc) | `web/src/routes/Saved.tsx` | `web/e2e/live.spec.ts` |
| Plain guesses beside the reader score | Air [`d1ece72a8066`](https://github.com/StephenSook/i-said-duck/commit/d1ece72a8066) | `scripts/count_reader.ts` | `web/e2e/how.spec.ts` |
| Privacy details and shared link pictures | Air [`208bd6fedf8b`](https://github.com/StephenSook/i-said-duck/commit/208bd6fedf8b) | `web/src/routes/Privacy.tsx` | `web/e2e/public-page.spec.ts` |
| Android practice without a coach or room | Air [`b109478b8500`](https://github.com/StephenSook/i-said-duck/commit/b109478b8500) | `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/screens/LivePages.kt` | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/JoinTest.kt` |
| Privacy checks inside packed apps | Junie [`0c00feec90df`](https://github.com/StephenSook/i-said-duck/commit/0c00feec90df) | `scripts/leak_scan.ts` | `scripts/leak_scan_packed.test.ts` |
| Standalone tests that start pnpm | Junie [`1a5689cc0101`](https://github.com/StephenSook/i-said-duck/commit/1a5689cc0101) | `scripts/pnpm.ts` | `web/src/habits/how.test.tsx` |
| Large text without clipping or splits | Junie [`c3997e6e34f8`](https://github.com/StephenSook/i-said-duck/commit/c3997e6e34f8) | `web/src/habits/habits.css` | `web/e2e/large-text.spec.ts` |
| Headings, tables and maps that fit large text | Junie [`a0de73f2d58c`](https://github.com/StephenSook/i-said-duck/commit/a0de73f2d58c) | `web/src/habits/habits.css` | `web/e2e/large-text.spec.ts` |
| Long words that shrink before splitting | Junie [`60a8a57f0024`](https://github.com/StephenSook/i-said-duck/commit/60a8a57f0024) | `web/src/ui/fit.ts` | `web/e2e/large-text.spec.ts` |
| Results when another seat does the job | Junie [`c03854191ff9`](https://github.com/StephenSook/i-said-duck/commit/c03854191ff9) | `web/src/local/lines.ts` | `web/src/reveal/no-clash.test.tsx` |
| Her hand clear of the round clock | Junie [`38364f8fb4a0`](https://github.com/StephenSook/i-said-duck/commit/38364f8fb4a0) | `web/src/reveal/Compare.tsx` | [`web/e2e/slider.spec.ts`](https://github.com/StephenSook/i-said-duck/commit/b6dc408975c0) |
| A link by hand when copying fails | Junie [`1a4362196f4a`](https://github.com/StephenSook/i-said-duck/commit/1a4362196f4a) | `web/src/local/CopyRound.tsx` | `web/e2e/round-link.spec.ts` |
| Notes from Qodana in our counting code | Junie [`4f2ba01b5ffa`](https://github.com/StephenSook/i-said-duck/commit/4f2ba01b5ffa) | `data-build/shuffle.py` | [`data-build/tests/test_depth.py`](https://github.com/StephenSook/i-said-duck/commit/b6dc408975c0) |
| Notes from Qodana in our Android app | Junie [`0a09e2be5758`](https://github.com/StephenSook/i-said-duck/commit/0a09e2be5758) | `apps/android/room/src/main/kotlin/com/stephensookra/isaidduck/room/live/Invite.kt` | [`apps/android/room/src/test/kotlin/com/stephensookra/isaidduck/room/live/InviteTest.kt`](https://github.com/StephenSook/i-said-duck/commit/536ec4433328) |
| A robot finger with a shaky hand | Junie [`4dbeb9c44bd6`](https://github.com/StephenSook/i-said-duck/commit/4dbeb9c44bd6) | `scripts/shaky_finger.ts` | `scripts/shaky_finger.test.ts` |
| The robot finger from every attacker | Junie [`0e9a1161e392`](https://github.com/StephenSook/i-said-duck/commit/0e9a1161e392) | `scripts/shaky_finger.ts` | `scripts/shaky_finger.test.ts` |
| Attack requests on every pull request | Junie [`114c87ba7aa1`](https://github.com/StephenSook/i-said-duck/commit/114c87ba7aa1) | `scripts/attack_report.ts` | `scripts/attack_report.test.ts` |
| Planted leaks on the page for judges | Junie [`7218988904d5`](https://github.com/StephenSook/i-said-duck/commit/7218988904d5) | `web/src/judges/leaks.ts` | `web/src/judges/leaks.test.ts` |
| Our WebStorm rule without WebStorm | Junie [`bef4ee1adf55`](https://github.com/StephenSook/i-said-duck/commit/bef4ee1adf55) | `scripts/ide_rule_plain.ts` | [`scripts/ide_rule_plain.test.ts`](https://github.com/StephenSook/i-said-duck/commit/592a5a791d3c) |
| 20 rooms at once without a crossed arrow | Junie [`adbdac2a0460`](https://github.com/StephenSook/i-said-duck/commit/adbdac2a0460) | `web/e2e/many-rooms.spec.ts` | [`web/e2e/many-rooms.spec.ts`](https://github.com/StephenSook/i-said-duck/commit/3f4a55791c44) |
| Results of people testing it, once measured | Junie [`c25e444f0a45`](https://github.com/StephenSook/i-said-duck/commit/c25e444f0a45) | `scripts/test_table.ts` | `scripts/test_table.test.ts` |
| Tests that no runner reads | Junie [`75ce81c6f5e7`](https://github.com/StephenSook/i-said-duck/commit/75ce81c6f5e7) | `scripts/check_test_routes.ts` | `scripts/check_test_routes.test.ts` |
| JetBrains Mono in the counting tables | Junie [`e2f8b290ee0b`](https://github.com/StephenSook/i-said-duck/commit/e2f8b290ee0b) | `web/src/habits/habits.css` | `web/e2e/habit-font.spec.ts` |
| Weak habits never sound sure | Junie [`7b1cfbd9581f`](https://github.com/StephenSook/i-said-duck/commit/7b1cfbd9581f) | `web/src/habits/say.ts` | `web/src/habits/weak-words.test.tsx` |
| The coach's phone says what was locked | Junie [`6f12beeefb12`](https://github.com/StephenSook/i-said-duck/commit/6f12beeefb12) | `apps/ios/Packages/DuckKit/Sources/DuckKit/OnlineCoach.swift` | `apps/ios/Packages/DuckKit/Tests/DuckKitTests/OnlineCoachTests.swift` |
| A shorter task list for judges | Junie [`b185cbb50244`](https://github.com/StephenSook/i-said-duck/commit/b185cbb50244) | `web/src/judges/Judges.tsx` | `web/src/judges/Judges.test.tsx` |
| First Android screens for a screen reader | Junie [`3d388e4e6bb6`](https://github.com/StephenSook/i-said-duck/commit/3d388e4e6bb6) | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/NamedTest.kt` | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/NamedTest.kt` |
| Android live room pages for a screen reader | Junie [`6e7b1a8cec59`](https://github.com/StephenSook/i-said-duck/commit/6e7b1a8cec59) | `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/screens/LivePages.kt` | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/NamedTest.kt` |
| Speed checks on a slow phone | Junie [`759191046810`](https://github.com/StephenSook/i-said-duck/commit/759191046810) | `scripts/check_size.ts` | `web/e2e/look-rules.spec.ts` |
| Private names stop a push | Junie [`138d615bbc25`](https://github.com/StephenSook/i-said-duck/commit/138d615bbc25) | `scripts/check_private_push.ts` | `scripts/private_push_scan.test.ts` |
| A round from the home screen | Junie [`c6fa91d18c94`](https://github.com/StephenSook/i-said-duck/commit/c6fa91d18c94) | `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/LastCardWidget.kt` | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/PhoneExtrasTest.kt` |
| Walls stop an arrow, typing stays in its field | Junie [`59042511aca7`](https://github.com/StephenSook/i-said-duck/commit/59042511aca7) | `web/e2e/wall-and-keys.spec.ts` | `web/src/map/walls.test.ts` |
| The big screen from an iPhone | Junie [`7e45faab8d1f`](https://github.com/StephenSook/i-said-duck/commit/7e45faab8d1f) | `apps/ios/Packages/DuckKit/Sources/DuckKit/CoachTicket.swift` | `apps/ios/Packages/DuckKit/Tests/DuckKitTests/OnlineCoachTests.swift` |
| The big screen from an Android phone | Junie [`7a1386cdd368`](https://github.com/StephenSook/i-said-duck/commit/7a1386cdd368) | `apps/android/room/src/main/kotlin/com/stephensookra/isaidduck/room/live/CoachTicket.kt` | `apps/android/room/src/test/kotlin/com/stephensookra/isaidduck/room/live/OnlineCoachTest.kt` |
| A save that got no answer | Junie [`453c63da1748`](https://github.com/StephenSook/i-said-duck/commit/453c63da1748) | `apps/ios/Packages/DuckKit/Sources/DuckKit/CoachSession.swift` | `apps/ios/Packages/DuckKit/Tests/DuckKitTests/CoachSessionTests.swift` |
| Many events in one count | Junie [`9136c912ad1e`](https://github.com/StephenSook/i-said-duck/commit/9136c912ad1e) | `web/src/habits/say.ts` | `web/src/habits/same-count.test.tsx` |
| No Wi-Fi question on the iPhone | Junie [`deb9e7f6b4e5`](https://github.com/StephenSook/i-said-duck/commit/deb9e7f6b4e5) | `apps/ios/project.yml` | `apps/ios/scripts/wifi-permission.test.mjs` |
| A habit after a lost round | Junie [`fa21fab951fc`](https://github.com/StephenSook/i-said-duck/commit/fa21fab951fc) | `data-build/questions.py` | `data-build/tests/test_questions.py` |
| Join a room from a practice | Junie [`d38a45f6798d`](https://github.com/StephenSook/i-said-duck/commit/d38a45f6798d) | `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/MainActivity.kt` | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/TableScreenTest.kt` |
| Names and sizes of Android controls | Junie [`e2bc726ff61b`](https://github.com/StephenSook/i-said-duck/commit/e2bc726ff61b) | `apps/android/app/src/main/kotlin/com/stephensookra/isaidduck/screens/Replay.kt` | `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/NamedTest.kt` |
| A lost code, an older room, a dropped player | Junie [`b95667d5b57f`](https://github.com/StephenSook/i-said-duck/commit/b95667d5b57f) | `server/test/new-code.test.ts` | `server/test/new-code.test.ts` |
| Tour to habit map, a missed goal | Junie [`2a37c8123f14`](https://github.com/StephenSook/i-said-duck/commit/2a37c8123f14) | `web/src/routes/Tour.tsx` | `web/e2e/tour.spec.ts` |
| Your guesses on this visit, and when to look | Junie [`32170997bf44`](https://github.com/StephenSook/i-said-duck/commit/32170997bf44) | `web/src/habits/Page.tsx` | `web/e2e/habit-next.spec.ts` |

</details>

<details>
<summary>People, agents and checks</summary>

We are two people, Stephen Sookra and Pravin Ireri. Agents wrote much of the code and drafted this page from [task records](docs/agent-tasks).

- Stephen chose one of two looks for the site and the main example round. Stephen approved new fields in the contract.
- Stephen asked an agent to mark the test cases despite the plan for a person.

20 of the 24 records from Dec 26, 2026 say "No person has reviewed it".

Pravin owns the server, contract and room rules. Stephen owns the site, counting, reader and apps.

Raw match files stay on Stephen's computer, away from Air and cloud agents. A [scan](scripts/leak_scan.ts) blocks IDs and exact times. Codex Cloud got written tasks with made-up data only, including the 3D table.

We rerun tests. Room tests caught all seven planted faults. On Android the agent planted 22 faults and one got through. It added a test. We replay failures on the room.

</details>

<details>
<summary>Counting error and missed tests</summary>

[Codex Cloud](docs/agent-tasks/2026-12-26-second-counter.md) got our written method, not our code. It wrote another counter and compared the two (`madeUp: true`). Its first version had four errors. It reported them and found ours.

A device exactly 3 metres off counts. We got 3.0000000000000013 metres and lost it. SQL too.

After [fixes](https://github.com/StephenSook/i-said-duck/commit/459ffc41e4) and a [test](data-build/tests/test_habits.py), the two agree on all 32,906 cases of 200 made-up seasons. [Hand checks](data-build/second/FINDINGS.md). Allow a few minutes with [uv](https://docs.astral.sh/uv/).

    cd data-build
    uv run python -m second.compare

- **A test that could not fail.** A test with random orders was never waited for. A [rule](eslint.config.js) catches this now.
- An agent approved some round pairs. An automatic review found one click could turn its yes into a person's yes. Fixed and tested.
- iPhone allowed impossible walks. Tests missed it. Outside reviews found it. After the fix, web and app gave the same answer for 40,000 made-up drawings.

</details>
