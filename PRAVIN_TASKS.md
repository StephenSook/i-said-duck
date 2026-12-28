# Pravin's tasks

Welcome. You own the live rooms, saved sessions, secrecy, hosting, uptime, the room proofs and the shared Rust core. The whole picture is in [TEAM.PLAN.md](TEAM.PLAN.md).

## Before you start

1. Join the Devpost team first. Until that is confirmed, please do not open any match data. You never need it for your tasks.
2. Install WebStorm and RustRover. Turn off detailed data sharing in both.
3. Turn on two-step sign-in for GitHub, Cloudflare and JetBrains.
4. Read `contracts/src/types.ts` and walk all eight loop steps through it. Tell Stephen what to change before we freeze it.

## What is already here, so you do not redo it

Stephen's side started on December 26 and needed a workspace to build in. So part of Task 3 is done: the pnpm workspace, the draft contract types, `contracts/constants.json`, linting, the secret scan, the AI-trailer check and a first CI run. Change anything you like in your folders.

**Still yours in Task 3:** `server/`, `parseClientMsg` and `parseServerMsg`, one example file per message, the pattern leak scan with its planted test, the job-count check, the Worker and its deploy key.

## Four contract questions to settle in your first review

1. `readArrows` needs the level of the spot, or an arrow that ends below it reads as a hit. Stephen's draft passes `spotLevel` as an extra option. `SceneRecord` should carry it too.
2. A player may want to stay where they are. Today a dot is refused as too short. Should `Draft` get a `hold: true`, or do we say "draw at least a step"?
3. The running speeds in `constants.json` are measured now. Read them from the file and never copy the numbers.
4. `isUsable` refuses a leave time below zero or past the round, an ability mark outside 0 to 1, more than 600 points, and points far off the map. The server must run it on every `lock`, and Rust `check_draft` must copy the same rules.

## Your order

- By Dec 30: Task 3
- By Jan 1: Stephen's first reader lands in `reader/ts/read.ts`. Wire it into the room
- By Jan 2: both planted bugs in Task 6 are found
- By Jan 3: Task 7 on the public link, plus the messages and states in Task 25
- By Jan 6: Tasks 11, 14, 15 and the rest of 25
- By Jan 7: the 20-room load test and the six-seat robot in Task 23
- By Jan 9: Task 20, attack Stephen's half
- By Jan 10: Task 23

## Your files

`server/`, `contracts/`, `core/`, `spec/`, `web/src/net/` and `web/src/routes/Cheat.tsx`. Please open a pull request for changes in Stephen's folders. He does the same for yours.

"P" is you and "S" is Stephen. Where a task names both, only the "P" lines are yours.

**Task 3. Repo and rails (P, S reviews).** Started December 26.
- [ ] Pravin pushes the empty workspace before Task 4 writes any code. Repo `i-said-duck`, worker `i-said-duck`. The deploy key in the repo secrets can only deploy.
- [ ] On Stephen's Mac: newer Node first on the path, `~/.cargo/bin` ahead of Homebrew. Check: one Rust build passes for iPhone, Android and the web.
- [x] MIT for our code and drawings. `NOTICE.md` says match data is not in the repo and not covered. Fonts and the animation library keep their own terms.
- [ ] First commit: licence file, `.gitignore`, secret scan, README, `.idea`, `.run`, `AGENTS.md`, TEAM.PLAN.md.
- [ ] CI runs types, lint, tests, the secret scan, an AI-trailer check and the leak scan. It fails if fewer jobs ran than expected.
- [ ] `contracts/` holds section 9, `parseClientMsg(raw: unknown): ClientMsg`, and one example file per message.
- [ ] Test `rejects_unknown_fields`: an answer carrying `isCoach: true` is refused, and the error names the field.
- [ ] Test `leak_scan_catches_plant`: a planted series id in a fixture turns CI red. Then remove it.
- [ ] Both of us walk all eight loop steps through the contracts, then approve them. A hello page is live on the public link.
- [ ] One small Junie task and one Air task are logged, each with its diff. Junie's by Dec 31.
- [ ] From the first commit, `docs/JETBRAINS-LOG.md` has one line per task: tool, agent, what we asked, what we changed or refused, commit. On Jan 3, 6 and 10 we count how many code tasks went through Air. The count goes in AI_SHOWCASE.md, even if it is low.
- [ ] Two leak scans. CI looks for patterns: seven-digit ids, exact times, raw field names. Before each push and upload from Stephen's Mac, `leak_scan.ts --names` also checks every real player and series name. Check: plant one real name in a scratch file, see it stopped, then remove it.
- **Done means:** a clean clone passes with one command, on both computers.

**Task 6. Room rules in TLA+ (P).** `spec/Room.tla`. Written before the room is finished. Both planted bugs found by Jan 2, or fast-check covers the room until they are.
- [ ] By Dec 31: the TLA+ tool is pinned by version and checksum. `pnpm spec` runs both models. A small file ties each model step to one real message.
- [ ] Four rules: `NoEarlyLeak`, `AnswerKeepsItsWording`, `OneAnswerPerSeat`, `RoomCanFinish`.
- [ ] Plant two bugs: an early send, and a late answer counted for the new words. Both must be found.
- [ ] Save both failures as files. `replay.test.ts` plays them on a broken room, which must fail, and on the real room, which must pass.
- [ ] A person reads every rule aloud and agrees it says what we mean. AI often writes these wrong.

**Task 7. Live room (P).** `server/src/room.ts`, `server/src/view.ts`.
- [ ] Every answer is saved before the player sees "Locked in". Phase, words, goals, locks and deadline are saved in one step. No timers in memory. Alarms only.
- [ ] Tests for a repeated alarm, and for a fifth answer that lands during the reveal.
- [ ] Test `sleeping_room_keeps_answers`: lock three, force the room to sleep, wake it, three remain.
- [ ] Test `no_early_answers`: an attacker on every role, by web request and socket, reads everything sent before the reveal and finds zero other answers, zero goals, and zero later counts for that room's habit. It also reads every public file except the named solo files, and every saved session. A planted leak must be caught first.
- [ ] Test `late_arrow_is_refused`. Test `reconnect_is_not_a_second_answer`. Test `two_rooms_share_nothing`.
- [ ] Test `player_cannot_act_as_coach`: a player sending `pick`, `reveal`, `seal`, `next`, `finish` or another seat is refused.
- [ ] The coach presses reveal. The button opens when all five are locked, or 30 seconds after the seal. Empty seats say "no answer". She sees how many reasons are missing. A reason sent after the reveal is refused. Test `late_reason_is_refused`.
- [ ] `http/attack.http` runs the same attack from WebStorm.
- [ ] At the reveal the room runs the TypeScript reader once and saves the result. Check: it stays under the free processor limit, measured on the live link. If not, the finger-width check runs on the coach's device.
- **Done means:** CI green, and the attack file learns nothing beyond what each role is meant to see. Only the coach sees "4 of 5 locked".

**Task 11. Rust core (P writes it, S runs it on match data).** `core/geometry/src/lib.rs` exports `read_arrows(json: &str) -> String` with the same shape as the TypeScript one.
- [ ] Open the 30 sealed drawings from Task 4 now, for the first time.
- [x] Rust and TypeScript agree on all 30 and on 10,000 random arrows.
- [ ] `sure` is false if a finger's width of shake changes the owner in more than 5% of 1,000 tries.
- [ ] The command-line build reads real movement on Stephen's Mac, and measures the running speeds again. They must be within 2% of the ones from Task 5.
- [x] It also exports `check_draft(draft_json, limits_json) -> String` with the same five words, and `reach_ring(start_json, leaveAt, limits_json) -> String`, a list of points.
- [ ] One command each builds it for the web, iPhone and Android, with one pinned wasm-bindgen. The output is never edited by hand. CI builds it again and fails if it differs.
- [ ] Reader against the human marks: at least 26 of 30. If not, the coach marks by hand, and we say so.

**Task 14. Saved sessions (P).** `server/src/sessions.ts`, D1.
- [ ] `POST /api/sessions` saves a finished session. `GET /api/sessions/:id` returns only the round until that visitor locks an answer. Then it returns the arrows, readings and final line. No names. Unguessable ids. A test proves the arrows stay hidden first.
- [ ] "Delete this session" needs the coach's own key and really deletes it, from the database and the room. A test reads it back and gets nothing.
- [ ] A new player can open a saved session, answer alone, and see where they differ.
- **Done means:** a second person opens a saved link, sees no arrows, locks, sees all five, and the coach's delete makes the link return nothing.

**Task 15. The scene check and our inspection (P).** `scripts/check_scene.ts`.
- [ ] It fails on: a rate with no count, no dates, good answers not locked first, a player name, raw rows, "will" or "usually" on a habit under 50%.
- [ ] Plant one of each. All are caught. Record the total honestly.
- [ ] `.idea/inspectionProfiles/`, owned by Pravin: the WebStorm inspection flags a rate shown without its count. The IDE server lets an agent run it.
- [ ] `docs/facts.json` is written only by `scripts/facts.ts`. The page, README and film read from it. CI fails on drift. CI can only check that the page matches the file. So `pnpm facts:recount` counts again on Stephen's Mac and writes its date into the file, and CI fails if that date is older than the last change to `habits.py`.

**Task 15b. Every JetBrains tool does its job once, for real.** Each line ends with a commit and a row in the log. A tool with no row by Jan 10 comes out of section 6 and out of the entry.
- [ ] (P, Jan 2) Run the room model with the TLA+ plugin. If it fails on 2026.3, say so and use the command line.
- [ ] (P, Jan 3) `ijhttp` runs `attack.http` in CI.
- [ ] (P, Jan 5) An agent steps through the planted late-answer bug with the debugger skill.
- [ ] (P, Jan 5) Qodana report on the Python half, saved.
- [ ] (S, Jan 4) The sealed Junie command line recounts the made-up season and finds the five planted habits.
- [ ] (S, Jan 4) One Air cloud task on made-up samples.
- [ ] (S, Jan 5) `checks.sql` run in DataGrip, with the matching counts saved.
- [ ] (S, Jan 5) Three real Code Notes sent back to an agent, with the commit before and after.
- [ ] (both, from the first merge) Air's command line reviews each risky merge.

**Task 20. Break it (S and P swap).** Core loop by Jan 6. Final web screens and both apps on Jan 7 and 8.
- [ ] `break-ui`, `ui-self-heal`, `web-design-guidelines`, `accessible-animation` and Lighthouse on every screen.
- [ ] Each of us attacks the other's half. Codex attacks the room, secrecy and reader, and recounts every number on screen. Three rounds at most.
- [ ] By Jan 9: two fresh reads of the whole repo, one by Codex and one by Gemini or Grok, against one fixed commit. The repo holds no match rows and no real counts, so this is allowed. Each finding is fixed or answered.
- [ ] Greptile reviews each risky pull request: rooms, secrecy, delete, deploy. If it cannot run, two clean families are enough.
- **Done means:** no open fault that stops the loop, leaks an answer or shows a wrong number.

**Task 23. Freeze and judging (P).**
- [ ] From Jan 10 to Jan 12, 10:00 AM ET, any change is allowed if the live site, the robot and the solo path stay green. After 2:00 PM ET, only corrections. Read staff rulings after the Jan 9 night session, and again on Jan 10 and 11.
- [ ] Export all JetBrains proof by Jan 18. Use Air and Junie, not AI Assistant, which ends about Jan 8.
- [ ] From the first public link, a robot opens the live site after every deploy and once an hour. From Jan 3 it finishes the whole solo path. By Jan 7 it also runs a six-seat room. A second alarm fires if the robot stops. Prove both on a wrong address. It runs until the data is switched off.
- [ ] A second copy of the solo path, made-up rounds only, runs on GitHub Pages. JUDGES.md gives it as the second link. Check: finish it with the first host blocked.
- [ ] Load-test 20 rooms by Jan 7. No deploys during tests, filming or judging.
- [ ] One setting, with no code change, swaps all match data for the made-up example: solo files, rooms, saved sessions and both phones. It also works during judging, because Cloud9 can end the licence at any time.
- [ ] It stays on until judging ends on Feb 3, 6:00 PM ET. The licence says data use ends with judging, so it goes off right after.
- **Done means:** the switch, the robot and its alarm have each been tried once on the live site. If a deploy fails the robot, the last good build goes back up first.

**Task 25. Room core and cheat tests (P).** `core/room-client`, `core/nearby`, `spec/Nearby.tla`. Messages, room states and `commit_bytes` by Jan 3. `check_draft`, `read_arrows` and `reach_ring` come from Task 11, by Jan 6.
- [ ] Interfaces: `check_draft`, `read_arrows`, `reach_ring`, `parse_server_msg`, `encode_client_msg`, `RoomClient.apply(Event) -> ClientState`, and `commit_bytes(room, round, wording, seat, key, draft, secret) -> Vec<u8>` with a length in front of each part.
- [x] Tests: `changed_arrow_is_caught`, `copied_fingerprint_fails`, `two_lists_are_caught`, `late_lock_is_refused`, `late_open_is_labelled`, `missing_phone_does_not_block_reveal`.
- [x] Both planted bugs are found by TLA+ and replayed on the real code.
- [ ] The same example files pass in Rust and TypeScript by Jan 3, and in Swift and Kotlin by Jan 6.
- **Done means:** six seats in one browser finish a round, and Peek, Change my arrow and Drop out are each refused or shown. That page ships as "Try to cheat".
- [x] Test `changed_goal_breaks_seal`.
- **Until it passes:** if a planted bug is not found or a cheat test fails, the apps use server rooms and solo play only, with no no-server claim. The claim comes back the day it passes.

**Task 30. Phone release (S submits, P runs the checks).** By Jan 10.
- [ ] The leak scan opens the iPhone, APK and store files. A planted fake id is caught first.
- [ ] The apps carry made-up rounds only, labelled. Real rounds load from our server if staff say yes, stay in memory, and stop with the data switch. The end date is also built in, because an offline phone cannot hear a switch.
- [ ] APK with its checksum on the GitHub release. The TestFlight public link turns on on Jan 10.
- [ ] If Apple has not approved the full build by Jan 10, the link serves the last approved one and the page says so. If none is approved, the page says "iPhone app waiting for Apple's review", shows the film clip and offers the web page.
- [ ] Filmed on real phones on Jan 8, from a tagged build that passed Task 20. Only a fault inside a filmed scene causes a new take on Jan 9. After Jan 12 we do not replace the APK.
- [ ] Testers are never paid or rewarded for using TestFlight. Apple bans it.
- [ ] Linux checks run on every push. iPhone builds run on Stephen's Mac, so CI stays at $0.
- **Done means:** a stranger installs each app from its link and finishes one round.

## 24. Added to Task 3, rails
- [ ] The scene upload accepts a short list of fields and refuses the rest. The leak scan reads the repo, the built site, saved server replies and app files. Check: one plant in each turns CI red.
- [ ] Junie attacks our data guard with made-up data. Check: its result is logged.
- [ ] One record per agent task: what we asked, the raw result before any human edit, what the person changed or refused, the commit. Failures stay in. Check: CI fails if a record names a missing commit.
- [ ] Never take an agent's word that tests passed. A person reruns them. Check: the rerun sits beside the diff.
- [ ] `docs/DESIGN.md` holds every colour, size and timing. Check: a script compares it with the CSS.
- [ ] One list of every service: owner, where its key is kept, who may use it, two-step sign-in (on, pending or not offered), quota, end date and the date checked. Names only, never a key. Both of us turn two-step sign-in on for GitHub, Cloudflare, Apple, Google and JetBrains. Check: filled in by Dec 30 and again on Jan 9.
- [ ] After each merge, check the job count and result on the exact main commit.
- [ ] Turn off detailed data sharing in every JetBrains IDE, on both computers. Check: dated screenshots.
- [ ] The animation library stays a package, never copied into the repo, with its licence named.

## 27. Added to Task 7, the live room
- [x] Plant 20 leaks across sockets, web requests, public files and saved sessions. Publish how many the tests caught, misses included.
- [x] Break `viewFor` in ten ways and count how many get caught. The web build may not import the room code.
- [ ] Send 10,000 random orders of events to the real room under the same four rules. Check: the planted late answer is found.
- [ ] Messages before the reveal are the same size no matter what others drew. Logs hold no paths or wording.
- [ ] One phone sends 200 messages in 10 seconds and the others still finish.
- [ ] An idle room with five phones really sleeps. Check: usage after the load test is under the free limit.
- [x] Turn off the server, database and fonts one at a time. The judge's path still finishes.

## 31. Added to Tasks 12, 14 and 15, proof
- [ ] Publish the luck check three ways, with every try counted: by round, by team in each match, and by match. Say plainly that the first is generous. Check: a second script agrees.
- [ ] Run the same arrows against 1,000 random doorways and publish how often the advice changes, even if it hurts us.
- [ ] A saved session opens again tomorrow with a similar round, beside the first arrows.
- [ ] A library of tried wordings with their results. Deleting a session deletes its wording too.
- [ ] No server route lists all scenes.
- [ ] The scene check also fails on: no patch, "improved", "proved", "learned", "heard", "landed", "wasted", "scouting tool". It reads product pages and scenes, not METHOD.md or "What we do not claim". It is one tool that Air and Junie can both call.
- [ ] In the IDE, delete later rounds from a made-up habit and watch it change from "alive" to "unclear" and stop the build.
- [ ] Every fact carries one tag: "counted in matches", "drawn by us" or "answered by real people".

# Rules of the contract

- `viewFor(role: Role, state: RoomState): View` is the only code that decides what a screen may see.
- The server takes seat and role from the token. A client can never name its own seat.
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

# How nobody can peek with no server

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

