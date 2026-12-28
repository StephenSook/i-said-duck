# For the judges

## Start here

[Run the site locally](README.md#run-it). You can take every seat yourself. All rounds are made up (`madeUp: true`).

1. **Find the habit.** At `/habits?habit=geese-pondside-alarm`, look for the alarm box on the map. Check the round count and dates. Choose "Practise this".
2. **Try the call.** At `/`, read the call. Who is "Somebody"? Press "Draw what you would do". Draw or choose a place and lock your answer for all five seats.
3. **Read the arrows.** Stay on `/`. Look at how many plans the arrows show. Did anyone reach the alarm box in time?
4. **Change the call.** On `/`, choose "Change the words". Replace "Somebody" with a seat. Try the similar round and answer again. Choose "Put both side by side" to compare the paths.
5. **Try the coach's view.** At `/together`, mark the answers you would accept and lock the call. Draw and lock an arrow. Tap the word you acted on.

## What the VALORANT category asks for

The words in quotes come from the [category page](https://cloud9.devpost.com/details/submission-specifics), read on Dec 25, 2026. All of our screens below show made-up teams.

| They ask | Our screen | How far it goes today |
|---|---|---|
| "Analyze opponent data to visualize where specific abilities are used" | Habit map, `/habits` | Works. Pick a team, map, side and ability, and see the spots on the map |
| "followed by recon, smokes, reactive stall, and flashes" | Habit map, the Ability list | Works. Placed devices come first in the list |
| "how often a team buys or possesses the weapon" | Habit map, Ability set to Operator or Odin | Works. It shows rounds held, and how many were bought or kept |
| "visually map where they set up on defense" | The same view | Works. It shows the early part of the round and the part after it |
| "whether Operator possession tends to shift between players or agents" | The same view | Partly. It counts the main holder and the agents, and never names a player |
| "filter findings by opponent team, map, player, agent, composition, patch, side, weapon, or specific ability" | Habit map, More filters | All but one. There is no player filter, because we count teams and not people |
| "heatmaps that utilize color gradients" | Habit map | Works. Light to dark, with the number of rounds printed on it |
| "Surface sample size, number of rounds/matches analyzed, event frequency, or other supporting evidence" | Habit map, "Every round" and "How sure is this" | Ability habits show their rounds, dates and matches. Operator and Odin show totals. |
| "suggest data-backed ways Cloud9 could respond" | Habit map, "What attackers did about it", then "Practise this" | Works on made-up rounds. It shows what teams tried. It never says that an answer wins |
| "identify our own recurring or potentially predictable tendencies" | Habit map, the switch from "Them" to "Us" | Works on made-up rounds. It says what the next opponent can read in our rounds, and if we still do it. Nothing in it is about Cloud9 yet |
| "at least one useful, data-backed tactical insight for Cloud9 and show supporting evidence" | None yet | Not done. We show made-up data only |
| "Instead of a chat-bot prompt format" | All of them | Works. There is no chat box. Everything is a map, a filter or a button |

## The judging criteria

The questions come from the [rules](https://cloud9.devpost.com/rules).

| Criterion | Screen | File | Test |
|---|---|---|---|
| "How thoroughly and skillfully does the project use JetBrains tools?" | "How it works", `/how`, and the small words that say where a fact came from | `web/src/ui/SourceTag.tsx` and [the log](docs/JETBRAINS-LOG.md), which shows 16 such tasks | `web/e2e/how.spec.ts` |
| "Does the project deliver a complete, coherent product experience, not just a technical proof of concept?" | The first page, `/` | `web/src/routes/Solo.tsx` | `web/e2e/loop.spec.ts` |
| "solving a real problem for a real audience" | Coach page and five seats, `/coach` | `web/src/routes/Coach.tsx` | `web/e2e/room.spec.ts` |
| "How creative and novel is the concept and does the project differ from existing concepts?" | The reveal, after the last arrow | `reader/ts/read.ts` | `web/e2e/look.spec.ts` |
| "Does the video clearly demonstrate the project working end-to-end?" | None, there is no film yet | None | None |

## What is not there yet

<!-- Refresh both task counts with pnpm exec tsx scripts/judges.ts --write -->
<!-- not-there-yet:start -->
This guide is a draft.

- **The public site**. There is no public site for judges yet. Run this copy on your computer.
- **The film**. There is no demo film yet.
- **The phone apps to install**. The code for both is here, with no download.
- **Match data on a screen**. Every team, map and round you can see is made up, so there is no insight for Cloud9 yet.
- **Sessions with people**. No coach and no team has used it.
- **Live rooms on several devices**. The pages join the room server. We tested separate browsers on one computer. A script also played a seat on a real iPhone over home Wi-Fi, in Safari and in our app. Two real Android phones shared one room in our app, by cable and over home Wi-Fi. No person has played a live round on phones yet. Live rooms are not online for judges.
- **Most of the work in JetBrains tools**. The log shows 16 tasks so far in Air or Junie. Most of the work ran outside those tools.
<!-- not-there-yet:end -->

Saved sessions work on a local server only. A coach can save a finished live room for someone new to try.

## Check one thing yourself

We say that nobody sees another player's arrow before the coach shows them all. This command joins a real room as every seat, looks at everything the server sends and hunts for a leak. First it plants a leak, to show that it can find one.

    pnpm install
    pnpm --filter server exec vitest run test/secrecy.test.ts

It needs no account and no key.

Want to check the counting? A second program was written from our description, by an agent that had not seen our code. The two agree on all 29,200 cases of 200 made-up seasons. It takes a few minutes and needs [uv](https://docs.astral.sh/uv/).

    cd data-build
    uv run python -m second.compare

## What we do not claim

- We do not say that a habit will happen again. We say what a team did, and if it still held in later matches.
- We do not know if a player understood the words. We see what they drew.
- We do not say that changing the words wins rounds. Nobody has tested that.
- We do not say where a thrown ability lands. The data has the place of the player, not of the landing.
- The part that reads the arrows missed its own bar. It agreed with the marker in 24 of 30 cases, and we wanted 26. The marker was an AI agent, not a person. The made-up cases were drawn, marked and scored on Dec 26, 2026. Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.
- No person has checked the pairs of similar rounds, the marks or the floors of the maps.
- The iPhone app has not run on a real iPad. Nobody has listened to either app with a screen reader.

## More to explore

- See the round in pictures at `/story`.
- [How we count and what the counts cannot say](docs/METHOD.md)
- [How we built it and what broke](AI_SHOWCASE.md)
- [The tool and agent for each task](docs/JETBRAINS-LOG.md)
- [What we asked each agent and what failed](docs/agent-tasks)
