# Loose ends

Stephen asked for honest saved and coach counts, recording labels from edit through export, matching app results and a time line a new player can read.

I used Codex outside Air because this task was assigned to this working copy. No commits. All examples below are made up (`madeUp: true`). Both product recording files stay empty.

## What changed

1. Saved puts the reveal caption on each group. The map no longer guesses the route. The visitor's arrow stays separate. Three answers leave two empty seats. An empty group says nobody answered once.
2. The small coach view now shows the same count and repeat warning as the wide view.
3. The editor checks the same recordings as playback. It checks the scene, five seats, made-up flag and dates before comparing the exact words. It trims outside spaces. Nearby suggestions come from that scene.
4. Finish keeps the visitor's choice. The card, print, picture and copied text share one caption. The seal time belongs to the visitor's choices. The recorded seats keep their own answers.
5. Both apps count seats, label reasons and name the seats that got there or used an ability. Compare shows each round's result. The solo reveal already had one main button. I kept the other actions quiet.
6. I used "first attacker" because the website already uses those words for who goes in. The time label can wrap above the seat ticks.

## Words

Braces stand for values from the round. Each row covers both apps unless marked. A blank result line means the title alone tells the story.

| Previous app words or condition | Website | Android and iPhone now |
| --- | --- | --- |
| Empty round could say "Nobody goes to that spot." | Nobody answered. | Nobody answered (title only) |
| Clear miss, existing words kept | Nobody took this job. / Nobody goes to that spot. | Nobody took this job. / Nobody goes to that spot. |
| Entry comes first | Attackers go in first | Attackers go in first |
| Right place, but the entry gets there first. | Seat {n} reaches the spot after the first attacker goes in. | Seat {n} reaches the spot after the first attacker goes in. |
| Same, several late | Seats {list} reach the spot after the first attacker goes in. | Seats {list} reach the spot after the first attacker goes in. |
| {n} arrows go to the same spot. | Seats {list} reach the spot in time. | Seats {list} reach the spot in time. |
| Ability covered the spot | Covered | Covered |
| One ability | Seat {n} covers the spot with an ability. | Seat {n} covers the spot with an ability. |
| Several abilities | Seats {list} cover the spot with an ability. | Seats {list} cover the spot with an ability. |
| Movement and ability | Seats {list} cover the spot by moving there or using an ability. | Seats {list} cover the spot by moving there or using an ability. |
| Late ability | Seat {n} uses an ability after the first attacker goes in. | Seat {n} uses an ability after the first attacker goes in. |
| Several late abilities | Seats {list} use abilities after the first attacker goes in. | Seats {list} use abilities after the first attacker goes in. |
| Reasons without a heading | Players said | Players said |
| Empty live group | Nobody answered. 1 live round. | Nobody answered. 1 live round. |
| Empty solo group | Nobody answered. 1 round alone. | Nobody answered. 1 round alone. |
| Live count, singular or plural | 1 seat answered. / {n} seats answered. | 1 seat answered. / {n} seats answered. |
| After the live count | 1 live round. We do not know how many people played or who saw it before. | 1 live round. We do not know how many people played or who saw it before. |
| Android "This one was you", iPhone had no partial caption | 1 person alone. 1 seat answered. 1 round. | 1 person alone. 1 seat answered. 1 round. |
| Android "All {n} were you", iPhone had no partial caption | 1 person alone. {n} seats answered. 1 round. | 1 person alone. {n} seats answered. 1 round. |
| Android "All five are you", iPhone tag kept | 1 person alone. All five are you. 1 round. | All five are you. |
| Android always said "Two similar rounds, not the same one." | The first and last maps show the same round again. | The first and last maps show the same round again. |
| It does not show that new words help. | You can see if the plans changed. We cannot tell if the new words helped. | You can see if the plans changed. We cannot tell if the new words helped. |
| Same words, formerly the same caution | The words did not change. | The words did not change. |
| Before entry | Before they go in | Before they go in |
| The spot stays open for {gap} s after entry at {t} s. | The spot stays open for {gap} s after the first attacker goes in at {t} s. | The spot stays open for {gap} s after the first attacker goes in at {t} s. |
| The spot is covered at entry ({t} s). | The spot is covered when the first attacker goes in at {t} s. | The spot is covered when the first attacker goes in at {t} s. |
| That covers the spot at entry. | The spot is covered when the first attacker goes in. | That covers the spot when the first attacker goes in. |
| iPhone test picture only, "The spot stays open for 0.59 s after entry." | The spot stays open for {time} after the first attacker goes in. | The spot stays open for 0.59 s after the first attacker goes in. |

The site can add a line about previous views. The apps do not infer browser history. Android keeps "All {n} arrows were you." in practice. Both keep "This shows how the test works." The same-map line only appears for a repeated map.

| Previous website words or condition | Website now | App equivalent |
| --- | --- | --- |
| Five players got one sentence. Draw what you would do. Then see what they did. | Draw what you would do. Then see the saved answers. | Saved link only |
| You and the first five / The first five | You and the first group / The first group | Saved link only |
| Saved group, reused caption | 1 seat answered. / {n} seats answered. Followed by "1 recorded round. We do not know how many people played or who saw it before." | Live count above |
| No saved answers | Nobody answered. 1 recorded round. | Live count above |
| Compact coach, missing caption | Live count above, with "This browser has shown this round before." on repeat | Live count above |
| Exact edit said "Nobody has answered this yet. You draw all five arrows." | Recorded run, {n} people, {date}. Draw one arrow or skip. | Website recording only |
| Card used the live count for a recording | Recorded run, {n} people, {date}. "{wording}" | Website recording only |
| If the group saw it before | They saw this round before. | Website recording only |
| Visitor drew | You / None of the five went this way. / {One, Two, Three, Four or Five} of the five went this way too. | Website recording only |
| Visitor skipped | You skipped this one. | Website recording only |
| The good answers were locked at {time}, before anyone drew. | You locked your choices at {time}. | Website recording only |
| Entry {t} s | First attacker {t} s | Table sentences above |
| Time open after entry | Time open after the first attacker goes in | Table sentences above |

## Checks

- Test first. The old web code failed the new saved group, compact coach, time label, exact edit and recorded card checks. The card failures included drawing, skipping and canvas text. The first saved test also exposed a route lookup in the map. I tested the full saved result and kept a separate map check. Both focused files passed all 32 tests after the fixes.
- Before the app changes the new Swift test could not compile because groupLine was missing. A source comparison found 7 of 8 phrases missing in each app before the changes. All 8 appeared after. This checks text only. I wrote the Android tests first but could not run them.
- Node 24. Type checks, lint and build passed. Root tests passed 918, skipped 1. The look check caught two 30 px values. I changed both to 32 px and it passed.
- The sandbox blocked the tsx pipe in `pnpm check` after the art check passed. I ran words, facts, look, scenes, leak scan and size separately with `node --import tsx`. They passed. Facts still lists 19 manual comparisons and 7 missing items.
- In apps/ios the ordinary `swift test --package-path Packages/DuckKit` hit cache and nested sandbox restrictions. With both module caches in the package build folder and SwiftPM's `--disable-sandbox`, 108 tests passed in 12 suites. Swift syntax parsing passed for Reveal, Compare and LoopTests.

## Not checked

- The sandbox blocked local listeners for `pnpm check:server` and Playwright. Approval requests for the blocked commands failed. After the build, Playwright listed 27 cases in one-arrow.spec.ts and table.spec.ts. None ran on port 4391.
- I did not see the layouts at 320, 390, 768 or 1366 px, double text, keyboard use, reduced motion, reload, printed pages or picture pixels. Tests checked markup and canvas text with a made-up recording outside product content.
- No Gradle, Xcode, simulator or device run. Swift parsing does not check app types. Android compilation and both native screens remain unchecked.

## After the agent

Claude Code ran what the sandbox could not. The Kotlin compiled on the first try: 83 room tests and 73 app tests passed. The iPhone package passed 108 tests. The browser tests ran after the branches were joined.

Commits: ba9fcb711ae1
