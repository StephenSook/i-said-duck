# I Said Duck: team plan

This is the build plan. Numbers skip where a section is not about the build.

A coach finds out what her players would really do with her words, and fixes them before the match.

She writes one sentence. Five players each draw where they would go. All five arrows appear at once. Then she changes the words and tests again on a similar round.

- **Stephen** builds the front end, both phone apps, the art, the match-data work, the film and the entry.
- **Pravin** builds the live rooms, saved sessions, secrecy, hosting, uptime, the room proofs and the shared Rust core. The full list is in [PRAVIN_TASKS.md](PRAVIN_TASKS.md).
- The contract between the two halves is [contracts/src/types.ts](contracts/src/types.ts). We both approve it, then it is frozen.

## Dates (latest-by, US Eastern)

- Dec 30: contracts approved, hello page live, phone trials done
- Jan 3: the whole loop works on the public link
- Jan 6: the hard parts pass their tests, or their fallback is live
- Jan 8: final look, both apps, filming on real phones
- Jan 9: film locked
- Jan 10: first full entry submitted
- Jan 12, 10:00 AM: last change. Devpost closes at 2:00 PM
- Jan 27 to Feb 3: judging. The site must stay up

## The loop

1. **Pick a habit.** The map shows where an opponent sets up, with counts.
2. **Write.** The coach writes one sentence and marks the answers she would be happy with. That locks before anyone draws.
3. **Draw.** Five phones show the habit, the sentence and one frozen round. Each player draws a path, sets when to leave, and marks an ability if they would use one.
4. **Say why, before seeing anyone.** Each player taps the word they acted on, then "I took it this way" or "I chose this".
5. **Reveal.** All five arrows appear together. One line counts it: "5 arrows, 3 plans." It counts arrows, because one person can fill every seat.
6. **Reword.** She changes the words. The players get a similar round, not the same one.
7. **Compare.** Old and new sit side by side, beside a group that got the same words again.
8. **Finish.** One printable line for the day before.

## 3. Rules for every task

- Real data, real people, no fiction. Recorded arrows always say "recorded", the date, how many people, and the exact sentence they answered.
- Match data stays outside the repo. No raw rows, player names, series ids or exact times in the repo, the site or any server reply. Positions are rounded to 1 metre.
- Match data and anything built from it goes only to Claude Code on Stephen's Mac and the sealed local Codex. Never to Codex Cloud, Grok, Gemini or ChatGPT. JetBrains agents work on code and made-up samples. Training and history stay off in every tool that opens the data.
- Nothing trained on match data is published. We publish rates, ranges, a few rounded frozen rounds and map floors, each only if the staff answers in Task 2 allow it.
- Never a rate without its count and dates.
- No player ranking or profile. Say the team and the ability.
- No match data inside any app file, and that includes map floors drawn from match positions. The printed card and every map inside an app are the made-up map, drawn by hand. An APK cannot be called back, and the licence bars passing the data on.
- No Riot art, maps, icons, sounds or footage. No Cloud9, JetBrains, GRID or team logos. The Riot notice and GRID credit sit in the footer.
- Nothing a judge opens may need a JetBrains licence, a paid key or a login. Licences end about Jan 19. Judging starts Jan 27.
- No em dashes, en dashes or curly quotes in anything a person reads.
- No AI co-author lines and no "Generated with" lines. Junie's is turned off before its first commit. Its proof is the log and the diff.
- **We build through JetBrains Air as much as we can.** Every code task that does not open match rows starts from Air inside WebStorm, PyCharm, IntelliJ IDEA or RustRover. Work outside Air gets a one-line reason in the log. Match rows are opened only by Claude Code on Stephen's Mac and the sealed local Codex.
- **Real counts stay out of this repo.** `docs/facts.json` here lists what our public pages say, each with its proof. Real counts stay on Stephen's Mac.
- One logical change per commit. Push after each. Merge commits only. Never rewrite public history.
- A task is done when someone else can run its check. Merged is not live: search the served page for the new text.
- $0 to run. Anything that bills needs Stephen's yes.

## 4. Five things most likely to go wrong for a real person

Each has a test in the task that owns it.
1. **A phone locks or loses Wi-Fi mid-draw.** The drawing survives, or the page says it did not. (Task 9)
2. **A late arrow arrives after the words changed.** The server refuses it and the page says so. It never counts for the new words. (Task 7)
3. **One of five never answers.** The coach can still reveal, and the empty seat says "no answer". (Task 7)
4. **A dot, a scribble or an impossible run is drawn.** The page asks again and scores nothing. (Task 4)
5. **Two judges open the link at once.** Neither sees the other's room. (Task 7)

## 5. Technology and why

**One setup for both of us.** One pnpm workspace: web, server, contracts, reader, scripts, spec. Node 22.22 or newer in `.node-version`. TypeScript stays under 6.1, because our lint tool does not support 7. Vitest, Playwright, ESLint, React Router and wrangler, all with exact versions in the lockfile. The one command is `pnpm install && pnpm check`. Python steps use `uv run`.

**Decided**
- **TypeScript for the site and server.** One set of types for both of us. Cloudflare rooms can also run Python, but their sleep and wake tests are for TypeScript.
- **One Durable Object per room.** It handles one message at a time, saves to its own database, and sleeps while phones stay connected. Free plan: 100,000 requests a day.
- **D1 database** for finished sessions and printed cards. No names, only seat numbers.
- **Python for the match data.** Cloud9's starter kit is Python too.

**The hard parts**
- **Rust arrow reader.** From a drawn path and its timing, it says who reaches the spot, when, and for how long it is uncovered. It then shakes each arrow by a finger's width a thousand times. If the answer changes, it says "too close to call". The same code runs in the browser and over real player movement on Stephen's Mac, so our "can a player get there in time" limit comes from real rounds. A plain TypeScript version is written first and must agree with it.
  - **It now has a job only it can do:** in a room with no server, the reader has to run on the phone. The same code runs in the browser, on iPhone, on Android and on Stephen's Mac.
  - **Drop rule:** if it does not match on all 30 marked cases by Jan 6, the TypeScript version goes live first. Rust replaces it the day it passes, and we do not claim Rust before that. Until then a server room sends its reading to the phones, and a no-server room shows the arrows and leave times with no verdict. The phone room rules have their own drop rule in Task 25.
- **TLA+ room rules.** A small model of the room, checked over every order of events for five seats and two wordings. We plant bugs, let it find them, then replay its failure on the real server. We say "checked", never "proved".
  - **Drop rule:** if two planted bugs are not found, or one cannot be replayed, random-order testing with fast-check takes its place.
- **Stan habit model.** Small samples look more certain than they are. The model pulls them toward what other teams do and gives a range.
  - **Drop rule:** it must predict later matches better than the raw rate and better than simple shrinkage (beta-binomial), and pass its own health checks. If not, the simple method ships. The screen stays the same.

**Looked at and left out, one reason each**
- **C, C++, Zig, assembly:** same job as Rust, with less safety. Nothing a judge can see.
- **Go, C#, Elixir:** a second server for a job the rooms already do.
- **React Native, Flutter, Kotlin Multiplatform:** they work, but Swift and Kotlin feel native on each phone, and Rust already gives us one shared brain.
- **R:** Stan already does this from Python. R stays as a spare recount.
- **Lean, Dafny, Coq:** they would prove that code matches a rule we drew by hand. They say nothing about players.
- **WebGPU, blockchain:** no job here. **3D** is in for one use only, where height means time (Part E). **On-device AI** is in only to write down what the coach says.

## 6. Every JetBrains tool, and its job

- **WebStorm:** the site and server. Shared run configurations. Code Notes on agent changes.
- **Air inside WebStorm:** the filmed loop. An agent changes code, a person leaves a note on a line, the agent fixes it, the check goes green.
- **Junie:** small, well-described tasks, such as tests for planted faults. Recheck its free tier on Jan 1.
- **PyCharm:** habit counts and the scene build.
- **DataGrip:** checks scenes and saved answers in a local copy.
- **RustRover:** the arrow reader and the phone room rules. Needs an install.
- **IntelliJ IDEA:** the whole Android app. Android Studio does not count for this event, so we never lean on it. Needs an install.
- **HTTP Client:** the attack file that asks for answers before the reveal.
- **The IDE's own MCP server:** lets an agent run the inspections itself.
- **Our own inspection:** "no rate without its count". It works in WebStorm and as a plain command, so CI runs it with no IDE.
- **TLA+ plugin** (community made): runs the room model in the IDE. Not yet tested on 2026.3.
- **JetBrains Mono:** small numbers on the evidence page.

**Also in, each with a task line in Task 15b:** Qodana on the Python half. The Junie command line, sealed on Stephen's Mac, recounts the made-up season with five planted habits and never opens match data. Air's command line as a second reviewer. One Air cloud task with made-up samples. The JetBrains debugger skill, so an agent steps through the planted late-answer bug. The free `ijhttp` command, so the attack file runs after the licences end.

**Xcode** is used for the iPhone app, and we say so openly. The organizers allow other editors beside a JetBrains tool. Air or Junie also gets real Swift tasks.

**Left out:** YouTrack, TeamCity and Android Studio do not count for this event. AI Assistant ends about Jan 8, so agent work goes through Air and Junie. A full plugin helps no coach and no lone judge.

## 8. Files

```
web/            Stephen   src/routes, src/map, src/draw, src/reveal, src/ui, src/art, src/table, e2e (Pravin: src/net for reconnect, src/routes/Cheat.tsx)
server/         Pravin    src/index.ts, src/room.ts, src/view.ts, src/sessions.ts, test, http/attack.http
contracts/      Pravin    src/types.ts, src/parse.ts, constants.json, fixtures   (Stephen reviews every change)
reader/         Stephen   ts reference, cases/marked-30.json
core/           Pravin    Rust: geometry, protocol, room-client, nearby, ffi, wasm, cli
apps/ios/       Stephen   SwiftUI app, Packages, Shaders
apps/android/   Stephen   Kotlin app, built in IntelliJ IDEA
spec/           Pravin    Room.tla, Nearby.tla, configs, traces, replay.test.ts
data-build/     Stephen   habits.py, answers.py, speed.py, mark_known.py, model.stan, scenes.py, floor.py, checks.sql, tests
content/        Stephen   made-up world, wordings, recorded answers for made-up rounds only
scripts/        shared    check_scene.ts, facts.ts, leak_scan.ts
docs/           Stephen   METHOD.md, EVIDENCE.md, DESIGN.md, ART.md, JETBRAINS-LOG.md, CLAIMS.md, SERVICES.md, agent-tasks/, facts.json
root                      TEAM.PLAN.md, PRAVIN_TASKS.md, AI_SHOWCASE.md, AGENTS.md, README, JUDGES.md, LICENSE, .idea, .run, .junie
```

Built scenes with positions are never committed. **Recorded answers for real rounds stay out of git too,** because an arrow starts at a real player's position. The leak scan fails if a committed answer file says `madeUp: false`.

**Match files do not ship with the site build.** `pnpm data:push` runs on Stephen's Mac and puts them in one private bucket, under `solo/` and `rooms/`. The site reads `solo/` through one small read-only path that does not use the room server. One setting, `DATA_MODE=match` or `made-up`, picks the folder. Check: deploy from a clean clone, then finish the solo path. Check: change the setting, and no match file answers.

The repo also holds one made-up sample round and a made-up season with five planted habits, both labelled "made up", so a clean clone runs without match data.

## 9. Rules of the contract

- `viewFor(role: Role, state: RoomState): View` is the only code that decides what a screen may see.
- The server takes seat and role from the token. A client can never name its own seat.
- The judges' link is the only exception. Its key sits after the #, leaves the address bar before anything else loads, and is never sent in an address. The browser's own history still keeps it.
- These types compiled in strict mode on Stephen's Mac on December 26, and a planted mistake was caught. That was on TypeScript 7. Task 3 compiles them again on the version we ship, before we both freeze them.
- **Before the reveal, the coach's room views carry early counts only** (`HabitEarly`). Habits used in live rooms are not in the public habit file until that room ends. The public map shows only habits kept for the solo path.
- **Web addresses.** `POST /api/rooms` returns roomId, coachToken, screenCode and five seatCodes. `GET /api/rooms/:id/socket` opens the live room. `POST /api/sessions` saves a finished one. `GET /api/sessions/:id` reads a visitorToken from a header. `POST /api/sessions/:id/lock` takes a Draft and returns a visitorToken plus the opened session. `DELETE /api/sessions/:id` needs the coach's delete key. `GET /api/health`.
- **Places.** Choosing a place from the list uses its stored route, so web, iPhone and Android all send the same path.
- **Levels.** Players see a small up or down choice only on maps with levels.
- `pick`, `reveal`, `seal`, `next` and `finish` work for the coach only. No arrow is accepted before the seal.
- **Enemies a player would not know about never leave Stephen's Mac.** Stephen marks the known ones on Stephen's Mac, and the coach confirms them if staff allow it. A position more than 2 seconds old shows as "not known".
- The seal is a salted hash of the coach's good answers. Everyone sees it before drawing. The answers and the salt come at the reveal, so anyone can check she did not change them.
- Reasons are hidden like arrows until the reveal.
- `parseServerMsg` has one example file for every view. The server, site, Rust and both phones read the same files.
- Before the reveal, nobody gets another person's arrow. Players and the shared screen get no goals and no later count.
- Every action except `hello` and `pick` names its round. If the round has moved on, it is refused, and the page says so. A repeated lock returns the first answer.
- Only the coach sees how many are locked. Players see "Waiting for the others".
- Live rooms never use a round from the public solo path, because its answers are public.
- The code a phone scans carries a one-use seat code. The room then gives that phone a private key to come back with after a drop.
- `contracts/constants.json` holds map units, where 0,0 is (top left, y goes down), normal and top running speed, finger width in metres, 1,000 shakes, the seed, the random method (xoshiro128**), the edge rule and a number tolerance of 0.001. Rust and TypeScript both read it. The first path point is always the player's dot. The deadline is `entryAt` from the SceneRecord, never a constant.
- Run time comes from path length and a real running speed. Finger speed is never scored.
- Tokens go in the first message, never in the link.

# Stephen's tasks

**Task 1. People and paper test (S).** It uses hand-drawn, made-up rounds, so the data licence does not hold it up.
- **Goal: 30 adult players in six groups, five outside coaches, and two college or Game Changers teams.** Ten players and one coach is only the floor.
- [ ] Coding never waits for people. Nobody gets a link until the core loop works. The first sessions run on paper or on the plain draw page.
- [ ] Stephen makes the kit: 12 normal instructions, answer sheets, a similar second round for each, scoring rules, a consent line.
- [ ] Stephen runs a dry run myself with fresh AI readers, to find confusing sheets. It is a rehearsal and never counts as evidence.
- [ ] The rules are written and dated before the first real answer. We never pick rounds because they split people.
- [ ] The coach marks the good answers first, without seeing ours. Every sheet shows the habit, same as the app.
- [ ] The outside coach writes or corrects all 12 lines herself. If no coach comes, the page says we wrote them.
- [ ] Two groups of five answer all 12. The coach sees the arrows and rewrites all 12.
- [ ] Each group retries on the second rounds: six with the same words, six with new words, swapped between groups. That gives 60 answers each way.
- [ ] Everyone answers three of them again hours later, to see how often a person disagrees with themselves.
- [ ] Sheets record the path, time, ability, the word acted on, and "took it this way" or "chose this".
- **Stop:** more than 4 in 5 first answers are right. Then normal coaching works, and we talk before building further.
- **Pass 1:** in each group, the danger is missed or handled wrongly in at least 4 of 12.
- [ ] With three groups, add a third set of rewrites she makes before seeing any arrows. That is the only way to say that seeing the arrows helped. With two groups, we never say it.
- [ ] One unrelated round sits between the first answer and the retry. Experience questions come last.
- [ ] A narrow miss means new people, never more answers from the same ones.
- **If Pass 2 fails:** every line saying new words helped comes out, we show the result, and Stephen decides what the page may claim.
- **Pass 2:** new words beat the same words by at least 9 right answers out of 60, and lead in both groups. That is a direction, not proof.
- **With four groups (20 people, 120 answers each way):** new words must win by at least 13 and lead in three of the four groups. We write down which size we use before the first answer and never switch after seeing results. This comes from my own simple model. Teammates' answers are alike, so real certainty is lower.
- **Decide by Jan 6.** If Pass 1 fails but Stop is not hit, run one new group. If it fails again, treat it as Stop. With no result by Jan 6, Stephen decides that day what the page may claim.
- **If people are late:** contracts, rooms, drawing and data go ahead. Art goes ahead too, once Stephen approves the three anchor drawings. Only lines that say new words helped wait for the result. The first coach and first two groups must be booked by Jan 2.
- **If no coach comes:** we mark the good answers ourselves, say so on the page, and make no claim about coaches.

**Task 3b. The made-up world (S).** Many steps need it, and no task made it.
- [ ] By Dec 28: `content/made-up/map.svg`, drawn by hand, `places.json`, and two rounds as SceneRecords marked made up.
- [x] By Dec 29: `print/map-card.pdf` with a busy border. (`scripts/map_card.test.ts`, `scripts/map_card.ts`)
- [ ] By Dec 31: a made-up season with five planted habits, and its answer file.
- **Done means:** the same file draws the web map, the printed card and both app maps.

**Task 4. Drawing (S).** `web/src/draw/DrawPad.tsx`, `reader/ts/read.ts`.
- The drawing uses plain pointer code. Animation and art load after the button works.
- [ ] First step, before any reader code runs: a person draws and marks 40 made-up drawings. 10 are for tuning. 30 are sealed in `reader/cases/marked-30.json` with a dated fingerprint, and first opened in Task 11.
- [ ] Test `wrong_level_does_not_reach`: an arrow that ends below the spot gives `nobody`.
- [ ] A first version with fixed inputs and outputs lands by Jan 1, so Pravin can wire it into the room.
- Produces `readArrows(answers: Answer[], spot: Point[], goals: Goal[], deadline: number): Reading` and `isUsable(d: Draft, limits: Limits): 'ok' | 'empty' | 'too-short' | 'scribble' | 'too-far'`.
- [ ] Tests: a dot is `too-short`. `too-far` means the path is longer than top speed times the time from leaving to the end of the round. Arriving after the enemy but before the round ends is `ok` and counts as late. One arrow into the spot in time gives `one`, none gives `nobody`, two gives `many`, one second late gives `nobody`.
- [ ] More tests: walking in with no ability does not meet `clear-with-ability`. If the goal is `ignore`, spending an ability there does not meet it.
- [x] Finger, mouse and tap-to-place all work. Drawing never scrolls the page at 360 px wide. (`web/e2e/browser.spec.ts`, `web/playwright.config.ts`)
- [ ] Keyboard path: choose a callout and a time from a list. The list never hints at the spot.
- [x] A ring shows how far a player can get. The ability stamp sits on the path. (`web/src/draw/DrawPad.tsx`)
- **Done means:** ten hand-marked drawings, at least 8 read correctly.

**Task 5. Data pipeline (S).** `data-build/habits.py`, `scenes.py`, `floor.py`.
- Produces `find_habits(casts, rounds) -> list[Habit]`, `build_scene(round_id) -> PublicScene`, `draw_floor(map_name) -> svg`.
- [ ] The data folder sits outside this repo and is read only. `habits.py` must match our December 26 recount before any number is shown.
- [ ] By Jan 1: `speed.py` measures normal and top running speed from real movement, with dashes and teleports left out.
- [ ] By Jan 1, noon: the first approved pair of rounds is ready, with the good answers saved. The Jan 2 session uses only that pair.
- [ ] Known enemies are marked in `mark_known.py`. The marks stay on Stephen's Mac. An unmarked enemy is left out. Check: a planted unmarked enemy never appears.
- [ ] Until Task 12 is decided, `range` is the simple shrinkage range at 90%, and the page says so.
- [ ] Recount in Junie, sealed, only if Stephen says yes. A person reruns its script. The counts match, or the difference is written down.
- [ ] **The counting rule, frozen:** count the whole team, never one player. Count every defence round where the team fielded that agent, whether or not they used the ability. A hit is a good-quality use within 3 metres of the team's busiest early spot. Ties take the earliest. The last third of matches is "later", rounded down. Other teams are counted the same way, before that cut. Rounds with a broken side order or an invalid session are dropped first. A habit set after second 40 divides by rounds still being played then. Attack habits use the same rule on attack rounds. If this rule changes, every case is recounted and every number here and in `facts.json` is replaced before anyone sees it.
- [ ] A habit needs 30 early rounds over 2 or more matches, an early rate of 40%, and twice the other teams' rate. It needs 10 later rounds.
- [ ] Alive: later rate at least 40% and still twice the others. Dead: 10% or less. Everything else: unclear.
- [ ] Tests with made-up rows: 30 of 60 then 0 of 20 is dead. A player who changed teams never carries a habit across. Hits never exceed rounds. A dead player never appears on a map. A missing other-teams rate fails the build.
- [ ] The counts are done again in SQL and must match exactly.
- [ ] Scenes freeze at second 8, 10 or 12, the same in both rounds of a pair, before any death. Similar rounds are picked by distance, and the coach approves each pair.
- [ ] Example habits use devices placed close to the player only: turret, trapwire, alarmbot, trademark.
- [ ] A habit that fails without its biggest match is marked thin.
- [ ] Every example is recounted at 2, 3 and 4 metres and with the cut moved one match. If the answer changes, the page says so.
- [ ] Every example is checked for a new team name or a mostly new roster. If either happened, it is not used as one team.
- [ ] The coach confirms the right answer really changes in round two. If the two answers are the same, that scene is cut.
- [ ] Check each real trap spot by eye on public match video. We take no clips.
- **Done means:** 8 to 12 scenes, with a second model family agreeing on every count. If staff said yes in writing, the outside coach approves each scene. If not, Stephen approves them, the page says "chosen by us", and she approves the made-up rounds only.

**Task 8. Coach screen, reveal, compare (S).** `web/src/routes/Coach.tsx`, `web/src/reveal/Reveal.tsx`.
- [x] Coach writes, marks the answers she would be happy with, and locks them. A lock icon and time show she did it first. (`web/e2e/room.spec.ts`, `web/src/routes/Coach.tsx`)
- [x] Reveal timing: 0.30 s dots, 0.45 to 1.05 s all arrows together, then nothing moves until 1.65 s. Then the spot, then one sentence at 2.10 s. "Change the words" at 2.40 s. (`web/e2e/look.spec.ts`, `web/src/reveal/Reveal.tsx`)
- [x] The spot is visible from the start, because the notes show it. At the reveal it changes state and shows its word. (`web/e2e/reading.spec.ts`, `web/src/reveal/Picture.tsx`)
- [x] Any click jumps to the end. Reduced motion and keyboard get the finished picture at once. (`web/e2e/look.spec.ts`, `web/src/reveal/Reveal.tsx`)
- [x] "Play it back" runs all five on one clock. The spot fills with deep coral stripes and shows the word "Open" while it is uncovered. (`web/e2e/reading.spec.ts`, `web/src/reveal/PlayBack.tsx`)
- [ ] Compare: two maps side by side, never one, because the round is different. The same-words group has equal size.
- [ ] Final line prints on one page, with a "skip this if" line and "no change for you" for players whose job stayed the same.
- **Done means:** shown for two seconds, a non-player can say what went wrong.

**Task 8b. The big screen for a web room (S).** By Jan 3. `web/src/routes/Screen.tsx`.
- [x] It opens from a code on the coach's page. It shows the map, the sentence and "Waiting for the others", then all five arrows at the reveal. It never shows goals, the later count, or how many have locked. Test `screen_never_shows_goals_before_reveal`. (`web/e2e/room.spec.ts`, `web/src/routes/Screen.tsx`)

**Task 9. Player phone (S, P for reconnect).** `web/src/routes/Play.tsx`.
- [ ] Join by QR code. No name, no account. Sentence, map, time, lock.
- [ ] Test on five real phones: reload, screen lock, Wi-Fi off mid-draw, late join. The drawing returns, or the page says it did not save.
- [x] Right after the lock, before the reveal: tap the word, then "took it this way" or "chose this". (`web/e2e/states.spec.ts`, `web/src/draw/Why.tsx`)

**Task 10. The judge's path (S).** `web/src/routes/Solo.tsx`, `content/recorded/`.
- [ ] Opens on the habit map from Task 13. That map is also the drawing surface.
- [ ] Works from uploaded files with the room server switched off. Test `solo_works_without_rooms` finishes the whole path that way.
- [x] The answers file loads only after the judge locks an arrow, presses "Skip drawing", or the recorded run starts. (`web/src/local/recorded.test.ts`, `web/src/local/replay.ts`)
- [x] Each visit starts fresh. The link can reopen a given step. (`web/e2e/practice.spec.ts`, `web/e2e/whole-recording.spec.ts`)
- [ ] A small link, "Skip drawing, show the five". Phone and coach screens also show side by side, for a judge with one laptop.
- [x] If a judge types their own words, show the closest recorded sentence and ask "Is this what you mean?" If not, say "Nobody has answered this yet". It never makes up arrows. (`web/e2e/whole-recording.spec.ts`, `web/src/reveal/diff.test.ts`)
- **Done means:** one cold stranger finishes alone, and we write down how long it took.

**Task 13. Habit map (S). Moved into the core, because this is what Category 1 asks for.** `web/src/routes/Habits.tsx`.
- [ ] By Jan 3: opponent, map, side and ability filters, already filled in. Counts, dates and other teams' rate beside every number.
- [ ] By Jan 6: agent, patch, round time, weapon and team composition filters. Operator and Odin positions use the same map.
- [x] One box per round, grouped by match. A number that no longer holds is struck out, with the new one beside it. (`web/e2e/habits.spec.ts`, `web/src/habits/Rounds.tsx`)
- [ ] Thin samples say "too few to say". The same data is one click away as a table.
- **Done means:** a stranger reads out who, where and how often within ten seconds.

**Task 12. Stan habit model (S).** `data-build/model.stan`.
- [ ] Written down before fitting: what it predicts (hits in later matches), how it is scored (log score), and which matches are held back.
- [ ] Fit on early rounds only. It ships only if it beats the raw rate and simple shrinkage on the held-back matches, and passes its health checks.
- [ ] Group rounds by match, because rounds in one match are alike.
- [ ] Publish how many habits we tried, how many held and how many faded.
- [ ] The fitted model never leaves Stephen's Mac.
- **Done means:** one page with the score of all three methods on later matches, even if ours loses.

**Task 16. Real sessions (S).** First on Jan 2, on the plain draw page or on paper. Second by Jan 7.
- [ ] Thirty adults is the goal. The first three groups are: names who, names when, same words. Each extra group records one more wording or one more scene. Ten is the floor, which leaves two groups and two choices for the judge.
- [ ] The outside coach finds one habit twice, with a timer: once by hand from public match video, once on our map. Two different teams, so she cannot remember the answer. Both times go in `facts.json`, even if we save little.
- [ ] Consent covers recorded arrows and filming. We store no names.
- [ ] The outside coach says, per scene, what a good answer is for alive and for dead. If they are the same, that scene is cut.
- [ ] One change a tester asked for ships, and we can point to the commit.
- [ ] Results are frozen even if they are bad. If a rewording did worse, it stays in.

**Task 17. Design system (S).** Follows `DESIGN-BRIEF.md` in full.
- **Feel:** loud frame, quiet centre. A bright cut-out world around one calm answer.
- **Colour tells you where you are:** sun yellow `#ffc93c` means you are a player. Pale sky `#d3f1ff` means you are the coach. Night `#2b2a7c` is the answer, on a white card. Paper `#f4f1e6` is proof. The story page uses sun, coral and mint. The 404 is pale mint.
- **On the map:** team arrows deep sky `#0067b8`, numbered 1 to 5. Your arrow ink `#0a1a33`, twice as thick, tagged "You". The spot is an ink ring with a word. It fills with deep coral `#c2321a` stripes only while uncovered. No five colours for five players. No green for right or red for wrong.
- **Type:** Google Sans Flex, narrow, heavy and round, for big titles. Nunito for text. Self-hosted, licences beside them.
- **Sizes:** 12 columns on a laptop, 4 on a phone. Title 88 px and 48 px. Answer 72 px and 48 px. Body 18 px and 17 px. Smallest 14 px. Buttons 48 px high.
- **Corners:** a full pill can be pressed. 24 px is a card. 12 px sits inside a card. No soft shadows, gradients or thin outlines.
- **Motion:** the swinging title, bounce buttons, swinging menu, tilted sheet, tilted tags, paint curtain and flying cards using our own timings in the brief. New `draw` move: 0.6 s, no bounce, all five start and end together.
- **Calm zones:** the sentence, the map, every count and the result card never bounce or tilt.
- **Limits, checked in CI:** 150 KB before the first button. 900 KB on first load. First button at 2.5 s on a slow phone and 1.0 s on a laptop. Contrast 4.5 for small text and 3 for large.
- [ ] Codex Astra and Opus 5.6 each build the same still screen. **Stephen picks one.** Fable 5.2 does the last full read of every screen, from pictures. The model that built a screen never judges it.
- [ ] Test at 320, 360, 390, 768, 1024, 1366 x 768, 1440 x 900 and 2560. Greyscale, colour-blind view, 200% zoom, keyboard only, reduced motion.
- **Done means:** Stephen picked a still, and the size, contrast and load checks are green in CI.

**Task 18. Screens (S).**
- **First screen:** sun page, two-line title, white card with map, sentence and button, coach drawing breaking the card's edge. Title idea: SAME WORDS. FIVE WAYS.
- **Player phone:** sentence, map, time, one button. Nothing moves while drawing.
- **Coach room:** map in eight columns, facts in four. "3 of 5 locked", never a half arrow.
- **Reveal:** same page, same map, no page change.
- **Compare:** two maps, two sentences.
- **Result:** night page, white card, one 72 px line.
- **Evidence:** a side sheet with plain counts.
- **How it works:** three short questions in plain words: "Who reaches the spot?", "Can anyone peek early?", "Is this habit real?" Each has one number, and the tool name with its command in small print below.
- **Every page footer:** the Riot notice and the GRID credit.
- **Story page:** the full story page. Full scope, started as soon as Stephen approves the anchor drawings. Details in Part F.
- **Every state:** loading, empty, one item, many items, too few rounds, error, offline, slow, 404.
- **Done means:** every screen and state has a saved picture from the live site at 390 and 1366 wide.

**Task 19. Art (S).** 8 scenes, 6 adult characters: one coach, five players who differ by hair, shape and clothes.
- [ ] Three anchor drawings first: the coach, one player in three poses, the main joke. **Stephen approves them before the rest.** Stephen picks the best version of each. Blender helps where a drawing needs real depth.
- [x] All eight scenes are in scope: the hero with one wire, five heads in a row, one wire into five tangles, one person checking a doorway, five straight wires, the unplugged cable, five empty chairs, and a loose plug for the 404. (`web/src/art/scenes.test.ts`, `web/src/art/Quiet.tsx`)
- [ ] The duck is in, on its own layer so it can move on its own. It never sits at the end of a wire and never faces the coach across one.
- [ ] All SVG, all ours, sources in the repo. Characters never look like Riot agents, real players or our testers.
- [ ] Final art does not wait for the paper test.
- **Done means:** Stephen approved the contact sheet of all eight scenes.

**Task 24. Two trials before anything else (S).** By Dec 30, on the build go.
- [ ] One coach device and five phones, iPhone and Android mixed, airplane mode with Bluetooth on, 20 rounds in a row.
- [ ] Try the hotspot in the same trial. If we use it, the film and page say "no internet", never "airplane mode".
- [ ] The printed map card, always the made-up map, tracks under normal room light, on both systems. It has a busy border to help.
- **Drop rule for Bluetooth:** if 20 in a row fails, the coach's device hosts the room over a local hotspot instead. Still no internet, and the secrecy steps do not change.
- **Drop rule for the card:** if tracking is shaky, the 3D view opens without the camera, and we do not claim the table trick.
- **Done means:** the count out of 20 and a video of the card test are saved, and each drop rule is marked taken or not. we try to add an iOS 17 or 18 simulator. If it will not install, the floor is iOS 26. The first Android commit comes from IntelliJ IDEA.

**Task 26. First builds out early (S).** By Jan 3.
- [ ] An honest small build that plays one made-up round alone goes to TestFlight, with the review note: practice only, no login, made-up rounds.
- [ ] It shows the five arrows and leave times with no verdict, and says so, because the Rust reader comes in the next build. Nobody writes a second reader in Swift or Kotlin.
- [ ] A signed APK installs on a clean Android phone.
- [ ] App names and icons carry no game name. Both apps hold the Riot notice. The privacy answers match what the app does.
- [ ] Privacy, standard encryption and the France setting are written in one decision note.
- **Done means:** the build shows in TestFlight as sent for review, and the APK opens on a phone that never had it.

**Task 27. Player screens on both phones (S).** By Jan 6.
- [ ] Join, notes, draw, time, lock, word, reveal, replay, final card. Plain screens by Jan 6. Same look as the web by Jan 7, with native touch, haptics and text sizes.
- [ ] Works in a server room and a nearby room. The screen always says which.
- [ ] Bad-day tests: airplane mode, screen lock, app killed, double lock, server restart. The drawing survives each one.
- [ ] A full round with the screen reader on, on both systems. Another with Switch Control and Switch Access, and one at the largest text size.
- [ ] Two Android test phones, Android 8 and Android 12, to see the plain band.
- [ ] The Android release build is tested, not only the debug one.
- **Done means:** one iPhone and one Android phone finish the same round in both room types.

**Task 28. Coach board and TV (S).** By Jan 7. The TV test runs on Jan 8.
- [ ] iPad layout: large map, notes, five seats, sealed answers. It also works on a phone and an Android tablet.
- [ ] The TV shows only what the room may see. Test `tv_never_shows_goals_before_reveal`.
- [ ] The coach speaks a sentence in airplane mode and fixes a wrong word. Typing always works.
- [ ] Print, AirDrop and share the final line.
- [ ] Apple Pencil or a stylus circles the spot. Check: the circle lands on the same map point as a finger.
- **Done means:** a coach runs one full round from the iPad with the TV on.

**Task 29. Table view (S).** By Jan 7, after the reveal works.
- [ ] Ribbons, hollow column, time slider, tap a path to follow one seat. Only after the reveal.
- [x] The same numbers as the flat map. A test compares both at five moments. (`web/e2e/table.spec.ts`)
- [ ] A version with no camera on phone and web. Reduced motion gets a still model. On the web, Three.js draws it and loads only when someone opens it.
- **Done means:** a non-player looks for two seconds and points at the gap.

**Task 30. Phone release (S submits, P runs the checks).** By Jan 10.
- [ ] The leak scan opens the iPhone, APK and store files. A planted fake id is caught first.
- [ ] The apps carry made-up rounds only, labelled. Real rounds load from our server if staff say yes, stay in memory, and stop with the data switch. The end date is also built in, because an offline phone cannot hear a switch.
- [ ] APK with its checksum on the GitHub release. The TestFlight public link turns on on Jan 10.
- [ ] If Apple has not approved the full build by Jan 10, the link serves the last approved one and the page says so. If none is approved, the page says "iPhone app waiting for Apple's review", shows the film clip and offers the web page.
- [ ] Filmed on real phones on Jan 8, from a tagged build that passed Task 20. Only a fault inside a filmed scene causes a new take on Jan 9. After Jan 12 we do not replace the APK.
- [ ] Testers are never paid or rewarded for using TestFlight. Apple bans it.
- [ ] Linux checks run on every push. iPhone builds run on Stephen's Mac, so CI stays at $0.
- **Done means:** a stranger installs each app from its link and finishes one round.

**Task 30b. Phone extras (S).** By Jan 10. The sentence, team and map never appear on a lock screen.
- [ ] Lock screen count for the coach. Check: it shows "3 of 5 locked" and nothing else.
- [ ] NFC tap to join. Check: one iPhone and one Android phone join by tap.
- [ ] "Your coach sent a round" alert. Check: it arrives on both systems with nothing private in it.
- [ ] Home screen widget that opens the next round. Check: it works after a restart.
- [ ] Apple Watch: the coach sees the locked count and presses reveal. Check: one full round run from the watch.

## 23. Added to Task 1 and Task 16, real people
- [ ] Stephen drafts the 12 instructions from the 20 real ones we collected, and the outside coach corrects or replaces each one. One clear control is a 13th sheet, scored apart and never counted in Pass 1 or Pass 2. Players never see the source list. Check: each has its source.
- [ ] Freeze scoring rules, group order and one main measure in a file with a dated fingerprint before the first answer. Count missing and unusable answers. Check: the published rules match the fingerprint.
- [ ] Consent covers arrows, filming, the coach's name (yes or no) and the organizers' right to promote the entry. Check: one signed sheet each.
- [ ] The coach writes the best move for "still there" and for "gone" before seeing ours. A scene where both are equal is cut. Check: a planted equal scene turns CI red.
- [ ] Real people also draw the second-team rounds after reading the old notes. Check: that round has its own people and date.
- [ ] Show "People agreed with themselves X of N, and with each other Y of N." Check: both come from `facts.json`.
- [ ] With 20 adults, add a fourth wording that is only shorter. Check: written before the test.

## 25. Added to Task 4 and Task 11, drawing and reading
- [x] The spot you see and the spot we score come from the same points. Check: `drawn_spot_is_scored_spot`. (`web/e2e/alone.spec.ts`)
- [ ] If the answer changes when the spot grows or shrinks by 1 metre, say "too close to call".
- [ ] The reveal sentence comes from real arrival times: "Right place, but the entry gets there first." Check: three marked cases give the exact words.
- [ ] Group the five arrows by path, with time kept: "5 arrows, 3 plans". Check: the groups match a human's.
- [ ] The reach ring fades at the edge. Refuse only past the outer edge, and say "No recorded player got here this fast." Dashes and teleports are left out of the speed limit.
- [x] Locking with nothing drawn is refused and scores nothing. Check: `empty_is_refused`. (`web/src/local/room.test.ts`)
- [ ] Pauses in a drawing replay but never change the reading. Check: `stroke_never_changes_reading`.

## 26. Added to Task 5, match data
- [ ] In each published set, at least one round in three has "go around" or "ignore" as a best answer. Check: a robot that always clears the spot fails, and so does one that does nothing.
- [ ] Changing only later matches never moves an early count. Late-round habits divide by rounds still being played. Check: both tests exist.
- [ ] Join teams by id. Use only valid sessions. Honour undo events. Drop uses between rounds and rounds with a broken side order. Keep uses marked out of grid. Check: a made-up row of each.
- [ ] METHOD.md names each filter. The build prints how many rows each one dropped, and those numbers stay private.
- [ ] Rounds need fair money, equal players alive, and all ten seen in the last 2 seconds. Check: a poor-buy round fails.
- [ ] Rebuild the clean "who is alive" table from the raw files with our own script. Check: same row count, or the difference is explained.
- [ ] The floor shows only where three or more players walked. Doorways, danger areas and place names are drawn by hand, and the page says so. A player signs off every place name.
- [ ] Use the height in each ability record to pick the Icebox level. Check: ten by eye.
- [ ] Count how many rounds we confirmed by eye on public video, and show it beside the habit.
- [ ] Every shown round says why it was picked. Players' answers never pick rounds.
- [ ] A finder test: a made-up season with five planted habits. It must report those five and nothing else.
- [ ] For throws that did damage, test the landing guess again with the plan written first. Show it only as a ring as wide as its real error, called "our estimate".

## 28. Added to Task 8, reveal and last line
- [x] Under the map, one time strip: five ticks, who arrives first, the gap, and when it was set in the early rounds, with the count. (`web/src/reveal/say.test.ts`, `web/src/reveal/TimeStrip.tsx`)
- [x] The empty uniform: if nobody takes the job, a faint outline stands there with "Nobody took this job." If two do, both light up. (`web/src/reveal/result.test.tsx`, `web/src/reveal/Picture.tsx`)
- [x] After the reveal, underline the words players tapped and grey the rest. Label it "Players said". (`web/src/reveal/result.test.tsx`, `web/src/style.css`)
- [x] When she rewords, old words are struck out and new ones marked. If more than one thing changed, say so. (`web/e2e/reading.spec.ts`, `web/src/reveal/diff.test.ts`)
- [x] One fixed hint: "Say who. Say when. Say what to do if it changes." No AI rewriting. (`web/src/ui/CoachForms.tsx`)
- [x] The card holds who, with what, when, the count with dates, the other teams' rate, and "skip it if" with one enemy fact. It prints only when the plan meets a goal she marked, or she ticks "leave this open on purpose". On the judge's path, if the recorded group met no goal, the card reads "Still open: nobody has this job." (`web/src/local/tomorrow.test.tsx`, `web/e2e/reading.spec.ts`)
- [x] A gone habit prints its own line: "We rarely saw it set from this spot: (count) rounds. Skip this check unless you see it," with the dates. (`web/src/local/lines.test.ts`)
- [x] Each player's phone ends with their own line, using a landmark, not only seconds. (`web/e2e/room.spec.ts`, `web/src/local/lines.test.ts`)
- [x] "Copy for team chat" and "Save as picture". (`web/e2e/alone.spec.ts`)
- [x] The replay slider works by mouse, finger and arrow keys, with the real pauses. (`web/e2e/slider.spec.ts`, `web/e2e/pauses.spec.ts`)
- [ ] Under each result: how many people, how many rounds, recorded or live, and if this group saw the round before.
- [x] An ability used where the habit has gone says "spent where this habit has stopped", never "wasted". (`web/src/reveal/say.test.ts`, `web/src/reveal/change.test.tsx`)
- [x] After several rounds, the worst split is listed first. (`web/src/reveal/say.test.ts`, `web/src/reveal/Compare.tsx`)
- [x] A button shows where the player stood when setting the device in those rounds, over the five arrows: "The player stood here in these rounds." (`web/e2e/alone.spec.ts`, `web/src/reveal/Picture.tsx`)
- [ ] After the compare step, a small link shows what happened in the round, marked "What happened, not the right answer". It waits for the staff answer on Riot's rules.
- [ ] By Jan 8: after locking, a player may guess one teammate's arrow. It stays hidden until the reveal, is never scored or saved, and can be skipped. Its message is already in the contract. Check: `guess_never_changes_reading`.

## 29. Added to Task 9 and Task 10, phone page and judge's path
- [x] First visit: a ghost finger draws one arrow. "Drag where you go", then "Set when". Each hint leaves once done. Nothing from practice is saved. (`web/e2e/alone.spec.ts`)
- [ ] A lock tapped while joining is kept. If a save fails, it says "Not saved".
- [x] One glowing gap marked "You". The judge's arrow never changes the recorded group's result. (`web/src/local/recorded.test.ts`, `web/src/map/Arrows.tsx`)
- [x] A true count after the judge draws: "Three of the five went this way too." If they skipped: "You skipped this one." (`web/src/local/recorded.test.ts`)
- [x] If the judge does nothing, the loop plays to the end, marked "Recorded run, not you". Any touch gives control back. (`web/e2e/whole-recording.spec.ts`, `web/src/reveal/idle.ts`)
- [x] Typed words: show the closest recorded sentence and ask "Is this what you mean?" No AI decides. (`web/e2e/whole-recording.spec.ts`, `web/src/local/recordings.ts`)
- [x] The coach and phone side by side share one session inside the browser, with no server. When the judge locks, both reveal the recorded five. (`web/e2e/whole-recording.spec.ts`, `web/src/local/recorded.test.ts`)
- [x] The link holds the round, wording and step, never a room key. A judge's arrow stays in their browser. (`web/e2e/alone.spec.ts`, `web/e2e/whole-recording.spec.ts`)
- [x] If recordings are missing, the judge draws all five seats, and the page says "All five are you." (`web/e2e/whole-recording.spec.ts`)
- [ ] The page opens with a few real rounds flipping past while the spot stays still, then the count. It can be skipped. The public round total stays under the limit staff gave.
- [ ] The outside coach's own voice plays the sentence if she agrees. In the replay, one soft note as each player reaches the spot. Sound is off until pressed.

## 30. Added to Task 13, the habit map
- [ ] **Task 13b (S), answers to a habit. By Jan 6.** `data-build/answers.py`. Cloud9 asked for this and no task had it. Under each habit: what attacking teams did there, with which ability and agent, from where and when, with rounds and dates. "Used by N teams", never "wins". Check: a second model recounts.
- [ ] Ability order: Cypher, Killjoy, Vyse and Chamber devices first, then recon, smokes, stall and flashes. Thrown ones say "used from here".
- [ ] Operator view: rounds held out of rounds played, bought or kept, which agent, how often it moved, forward or back, 0 to 20 against 20 to 40 seconds. Odin the same. It says "their main Operator player", with no name: how many Operator rounds that one player held, and how often it went to someone else. Check: a coach agrees on 20 rounds.
- [x] "Check an old note": she picks what her note says and gets alive, unclear, gone or no count. Typed text stays in her browser. (`web/e2e/habits.spec.ts`)
- [ ] "See it yourself": three rounds per example with date, opponent, map and round number, so she can find the public video. It comes down if staff say no. We never copy footage.
- [ ] Boxes and counts come from one list. A box opens to its date and opponent. That comes down if staff say no.
- [ ] Four different sentences: "They never did this in 40 rounds", "Too few rounds to say", "No matches in the data", and "The match data does not record this ability". Some abilities never appear in the feed, so without the last one the map would say something false. Check: a test picks an unrecorded ability and gets the fourth sentence.
- [x] Sort by the low end of the range, so 30 of 60 beats 2 of 3. (`web/src/habits/count.test.ts`)
- [x] The number is struck out in front of you when the later matches open. (`web/e2e/habits.spec.ts`)
- [ ] Shading goes light to dark by count, with the number on it. Every count shows event, patch, dates and how many matches.
- [x] Say which positions are fast and which are once a second. (`web/src/habits/say.test.ts`, `web/src/habits/Page.tsx`)
- [ ] Show five strangers real rounds and a set with no habit. Four must find the spot in ten seconds, and nobody should find one in the other set.

## 32. Added to Tasks 17, 18 and 19, the whole look
- [ ] Story page, full: a big turning disc of four scenes (say it, draw it, see it split, fix it), double tilted photo frames, titles that pop in, the giant word SPLIT falling apart letter by letter, sloped edges, drifting clouds, flying cards, a "next stop" block, and a footer where our characters peek over a giant logo.
- [ ] White pill menu in the corner. The logo shrinks to an icon on scroll and takes the page's colour. The menu is one big tilted sheet.
- [x] Characters blink and move a little every 4 to 8 seconds, only on screen, never while someone draws. One button pauses all of it. (`web/e2e/look.spec.ts`, `web/src/ui/frame.css`)
- [ ] **The first screen had a clash:** the plan opened on the habit map and on the example card. It is now one card, with four filters in one line above the map. Sentence, map and button all show at 1366 x 768, 1920 x 1080 and on a real phone.
- [ ] Main title sits left, figure sits right on the bottom edge. On a phone the figure peeks over the card. It never covers words.
- [x] Exact colours: white `#ffffff`, sky `#00aeef`, pale sun `#fff1bf`, pale night `#e2e0fa`, pale mint `#d3f5e6`, deep mint `#0b6b4c`, coral `#ff5a36`, mint `#2fc48d`. An uncovered spot uses deep coral, because plain coral is too weak on paper. (`web/src/style.css`, `web/src/map/MapView.tsx`)
- [x] Your arrow gets a paper gap and a thicker line, because ink and deep sky are close in brightness. (`web/src/reveal/change.test.tsx`, `web/src/map/Arrows.tsx`)
- [ ] Title font at its narrowest, heaviest and roundest, stretched 1.35 times tall. If a letter closes up, use Bebas Neue with a round outline.
- [x] Move timings: open 0.9 s, sheet 0.4 in and 0.2 out, pop 0.8, press 0.12, hover 0.4, swing 0.5 in and 0.2 out, turn 1, throw 1, frame 0.8, sweep 0.7. (`web/src/ui/timing.test.ts`)
- [ ] Every move can be interrupted. Things leave faster than they arrive. The first click works before anything finishes moving. Pages start still if reduced motion is on.
- [ ] Spacing uses only 4, 8, 12, 16, 20, 24, 32, 48, 64, 96 and 128. Text aligns left. Smooth scroll on the story page only.
- [ ] Waiting says "Getting the five answers", and never draws them one by one. Each arrowhead shows its second. Phones say "Look at the big screen".
- [ ] Result card: the big line, one plain sentence, one table of three rows, one next step.
- [ ] Every state is written out: loading keeps its size, empty shows the button that fills it, an error keeps your sentence and arrow.
- [ ] One art style sheet, the same heads and arms reused, a script that snaps fills to our colours, one contact sheet checked by eye. The art list says how each picture was made.
- [ ] Limits: scripts 250 KB, fonts 80 KB, main picture painted in 2.5 s on a slow phone, 60 frames a second, no tracking, no cookie box.
- [ ] One hint per screen. On Jan 5, list every screen and remove or merge at least one.

## 33. Added to Task 20, breaking it
- [ ] A robot opens every filter, scene and link. It fails on NaN, "undefined", a blank map, sideways scroll or a console error, and on opening zero screens.
- [x] Test very short and very long names, a Korean name, 0, 1 and 1,284 rounds. (`web/e2e/habits.spec.ts`)
- [ ] Our weakest test result is on the live page, not only in the README. Check: a script compares the two.
- [x] Pressing any button twice does the action once. Check: a test double-presses every button in the loop. (`web/e2e/states.spec.ts`)
- [ ] `review-animations`, `interrupt-ui`, `animation-performance`, `fix-layout-shift`, `ux-expert` and `dataviz` on every screen. The model family that did not build it reviews it.
- [ ] An agent drives our page in the IDE browser, finds one fault and fixes it. We claim it only if it happens.

# The phone app

## 18. Is there a real reason for one? Yes.

Four things a web page cannot do:
1. **Run the whole practice with no internet and no server.** Six devices, airplane mode, one reveal.
2. **With no server, keep each arrow on the player's own phone until the round is closed.** Not even our server has it.
3. **Stand the five paths up on the table in 3D.** Height is time. Two lines that cross on a flat map may be five seconds apart, and here you can see it.
4. **Put a clean room view on a TV** while the coach's answers stay on her iPad until the reveal.

**Honest limits**
- Players can still join from a web page with no install. The app is for the room with bad Wi-Fi.

## 19. What it does

**Coach, on iPad or phone**
- Opens with no account. Picks a round. Says the sentence out loud and the device writes it down offline, or she types it.
- Marks the good answers and seals them. Shows one code per seat, one after another. Five phones join.
- Sees "3 of 5 locked", never part of an arrow. Presses reveal. The TV shows it at the same moment.
- Changes the words, runs a similar round, then prints or AirDrops the final line.
- Apple Pencil or a stylus circles the spot. Drawing speed is never scored.

**Player, on iPhone or Android**
- Scans, gets a seat number, no name. Reads the notes and the sentence, draws, sets the time, locks, taps the word.
- "Pick up your phones." All five count 3, 2, 1 together, then all five arrows show.
- **You feel the gap.** In the replay the phone ticks softly while the spot is covered, and the ticks stop while it is empty. Everyone feels the same thing, so nobody is singled out. It always shows on screen too.

**Alone:** the app opens straight into a round. No room needed.

**For everyone:** VoiceOver, TalkBack, Switch Control and big text. The callout-and-time list is a full way to play without drawing. After the reveal it reads out: "Seats 2 and 4 arrive. The spot is open for 3 seconds."

**Table view, the wow moment:** point the phone at the printed map. Five ribbons rise off the paper. The spot is a tall column, hollow wherever nobody covers it. Drag up and down to move through time. The same model opens without a camera, and on the website a laptop judge turns it with the mouse.

## 20. How nobody can peek with no server

> Steps 1 to 5 and the list below changed on December 27, after four ways to cheat were found. Pravin and Stephen approved all of it. The signature on each lock, in steps 3 and 4, is commit df30a6f. **The last sentence of step 1, about `join`, came later, in commit 606e17a. Pravin and Stephen approved it.**

1. The coach's code carries the room, her device's key, the seat and a one-use seat code. Every message is signed with its sender's key, so a fake coach nearby cannot copy her. Only a phone's `join` goes without a signature, because a signature would give its key away before the list of who is in.
2. Each phone makes a new key for each room. First it sends only a fingerprint of the room, its seat and that key. The coach closes joining, and her device sends one list of the five seats: a fingerprint, or "empty". Only then does each phone show its key, and every phone checks each key against that list. Two seats with the same key are refused. A phone that drops keeps its key for that room. Nobody can join after this. For one more player, start a new room, with new keys and new digits.
   Then all six screens show the same six digits, made from the coach's key and all five places, the empty ones too. Someone reads them aloud, and each player says they match before their phone will lock an answer. The screen says how many phones are in, so people can count them. If the digits match, nobody is sitting in the middle, short of a one in a million guess.
3. When you lock, your phone sends only a sealed fingerprint of your answer. The arrow stays on your phone. With it goes a signature that covers the whole round, your seat and the fingerprint. A phone signs one lock per round. After a drop it sends the same one again.
4. When everyone has locked, or the coach closes the round after 30 seconds, her device sends one list with five places: a fingerprint, or "no answer". What gets signed also covers the round, the words, the coach's seal and the five keys.
   - The list carries the signature of each lock. A phone refuses a list where one is missing or does not fit, so nobody can make up a lock or use one made for other words. A place has both a fingerprint and a signature, or neither.
   - A phone signs one list per round, and no other one after it. It takes no second set of words under the same round name.
   - A phone refuses a list that leaves out or changes its own fingerprint.
   - A phone waits out the 30 seconds on its own clock before it signs a list where a player in the room has no answer.
   - A phone that drops before signing is marked and does not block the rest.
5. A phone sends its arrow by itself only when at least 3 of the 5 seats, its own included, signed the same list. With fewer, it names who is missing, and the player must tap to open. Each arrow goes out with its secret, and every phone checks all five against the signed list, late ones too. A changed arrow shows "answer did not match".

**What happens when it goes wrong**
- Phone drops before locking: the drawing is still there when it comes back.
- Phone drops after locking: the seat says "locked, not opened yet". It can open late, and it says "opened late".
- A player leaves before the coach closes joining: the room goes on without them, and the coach sees who left. If they leave after it and before their key came, nobody gets the digits. The coach sees who is missing, and waits or starts a new room.
- Someone nearby copies a player's `join` and sends it after that player dropped: the seat only looks present until its phone sends something signed. The coach may have to press "Go on", or wait for the real phone if no digits are up yet. The copy cannot show a key, lock, sign or open for that seat, and the real phone still gets back in.
- A player with no answer taps late: they still see the result.
- A locked answer is not on the list, because it came too late or the coach's device left it out: that phone says so until the room ends. So does a warning that someone may be in the middle.
- Phone never comes back: "locked, never opened". We never guess an arrow.
- An arrow matches, but nobody could run it, or it does not start at its player's own dot: every screen says "refused" and why, on time or late. It is not drawn and does not count as an answer. An honest phone checks this before it locks, so its player draws again.
- An arrow goes through a wall: other phones cannot check walls here, only the player's own app does.
- Someone sees the others and then refuses to open: we cannot stop that. Everyone sees it, and they cannot change their answer.
- The coach's device makes up a lock for someone who is still drawing, or shows one from other words or an earlier round: every phone refuses that list and says so until the room ends. No arrow leaves.
- The coach's device closes the round after 30 seconds and does not tell a player: we cannot stop that. They can still lock, but their answer is on nobody else's list, and their phone names who is missing.
- The coach's device calls an arrow late that came on time: we cannot stop that. Nothing signed says when it came.
- The coach's device works together with a player: that phone can sign two lists, so two groups of players can each see 3 signatures. We cannot stop that.
- A player puts back an old copy of what their own phone stored, or runs a changed app: that phone can sign a second lock or a second list. We cannot stop that. An honest coach's device keeps the first lock, so the others see "locked, not opened yet" and the arrow cannot be swapped. If the coach's device helps, two groups of players can each see 3 signatures, as above. After the room ends, an old copy is of no use, because the key is gone.
- The coach's device fills an empty seat with a fake phone: it signs both lists the same way. We cannot stop that. The screen says how many phones are in, so count them.
- Fewer than 3 signed and the player taps to open: the coach's device may have made up the dropouts. Look around the room before you tap.
- The coach's device hides an arrow and says it was never opened, or spoils it on the way: we cannot stop that. The owner's phone shows it.
- The coach's device never opens the good answers she marked: we cannot stop that. Every phone says they were not opened. She cannot change them.
- A player changes the reason they gave, or the coach's device does: the fingerprint covers the arrow, not the reason.

**We say, with no server:** "Your arrow stays on your phone until the round is closed." **In a server room:** "Our server holds your arrow and shows it to nobody until the reveal." **We never say:** "impossible to cheat".

## 21. How it is built

**Exact recipe, so three builders match.** Fingerprints are SHA-256. Signatures are ECDSA P-256, sent as 64 raw bytes in base64url, because each system packs them differently. Each phone checks every signature in `all-signed` against its own copy of the list before it opens. The six digits come from one Rust function, `room_code(roomKey, phoneKeys)`. A phone's key is sent as its 65 raw bytes in base64url. An empty seat is an empty part. What a phone signs when it locks comes from `lock_bytes(room, roomKey, phoneKeys, round, seat, hash)` and starts with `duck-lock-1`, so it never passes as another signature. The coach's seal comes from `seal_bytes(room, round, wording, goals, salt)`, with a length in front of each part. Rust owns bytes and states. Swift and Kotlin own sending and receiving, behind one `Transport` interface.

- **iPhone and iPad:** Swift and SwiftUI. RealityKit and ARKit for the table view. Metal draws the soft band that shows how unsure the reader is.
- **Android:** Kotlin and Jetpack Compose, built in IntelliJ IDEA. SceneView and ARCore for the table view. AGSL draws the same band on Android 13 and up, plain drawing below that.
- **Rust core, shared by the website and both phones:** arrow reader, message format, room states, and the exact bytes that get fingerprinted. UniFFI makes the Swift and Kotlin bridges.
- **Fingerprints and signatures** use each phone's own system tools, never our own crypto. That keeps Apple's export question simple.
- **Phones talk over Bluetooth Low Energy,** because it is the one path that iPhone and Android share.
- **TLA+ covers the no-server room too.** Two new rules: `NoOpenBeforeSignedList` and `OneListForEveryone`. Two more planted bugs.
- **Zig and C++** stay out. They would only copy what Rust does.

**Already proven on Stephen's Mac today, with a throwaway test (MEASURED):**
- Rust ran from Swift inside an iPhone simulator with the right answer.
- Rust ran from Kotlin in a test. A small signed Android app built at 1.36 MB. It has not run on a phone yet.

**Dead ends we avoid**
- Apple's old Multipeer tool: Apple is retiring it in iOS 27.
- Google Play Instant: ended in December 2025.
- App Clips: they cannot use speech or run offline, so the web page is our no-install door.

**Versions to pin:** Xcode 27.2, Kotlin 2.5.0, Gradle 9.9.1, Android Gradle plugin 9.4.1, Compose BOM 2026.09.00, UniFFI 0.33.0, cargo-ndk 4.1.2, NDK 30. Rust 1.100.1 in `rust-toolchain.toml` with the iPhone, Android and web targets. Java 21 from Homebrew, not the one inside Android Studio. App id on both: `com.stephensookra.isaidduck`. It can never change after the first upload. Android 8 and up. The iPhone floor is the oldest system we have really run the app on.

