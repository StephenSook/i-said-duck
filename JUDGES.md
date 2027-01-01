# For judges

## Start here

**[Watch the whole round](https://i-said-duck.stephensookra.workers.dev/#tour)**. Example answers on made-up rounds (`madeUp: true`).

On [Start](https://i-said-duck.stephensookra.workers.dev), press **Play the example**. About 14 seconds, no drawing. [Habit map](https://i-said-duck.stephensookra.workers.dev/habits) shows where trap setters stood. Site down? Use [the copy](https://i-said-duck-backup.vercel.app) without rooms, or [run it](README.md#run-it).

1. **Try it yourself**, then **Draw what you would do**. Draw or pick a place. Lock each seat's arrow, then **Skip**.
2. **Change the words**. Name a seat. **Try it on a similar round**. Answer again. **Put both side by side**.
3. **Write the last line** or **Finish with these words**. Check the job if asked. **Make the card**, then **Copy for team chat**.

Open [the coach room](https://i-said-duck.stephensookra.workers.dev/coach) and share a seat code. **Save for someone new** lets a substitute try it.

## The judging criteria

`pnpm check` needs `python3`. Before browser tests, run `pnpm exec playwright install chromium`.

[Rules](https://cloud9.devpost.com/rules) | Screen | Test
---|---|---
"How thoroughly and skillfully does the project use JetBrains tools?" | Codex in Air connected the live room at `/coach` ([code](web/src/local/liveTicket.ts), [fixes](AI_SHOWCASE.md)). WebStorm marks a rate without its count (`pnpm ide:rule`, or `pnpm ide:rule:plain` without it). 52 tasks in [Air or Junie](docs/JETBRAINS-LOG.md). | [live.spec.ts](web/e2e/live.spec.ts) `pnpm build && pnpm e2e:live`
"Does the project deliver a complete, coherent product experience, not just a technical proof of concept?" | Play alone at `/` | [loop.spec.ts](web/e2e/loop.spec.ts)
"solving a real problem for a real audience" | A coach gives five players one sentence at `/coach` | [live.spec.ts](web/e2e/live.spec.ts), seven browser sessions in one round
"How creative and novel is the concept and does the project differ from existing concepts?" | Five people draw the same sentence privately. Arrows appear together. Compare both calls. | [secrecy.test.ts](server/test/secrecy.test.ts), [reveal.spec.ts](web/e2e/reveal.spec.ts)
"Does the video clearly demonstrate the project working end-to-end?" | No film | None

## Phone apps

[iPhone](https://testflight.apple.com/join/Z1QVZPKu) through TestFlight, or [Android](https://github.com/StephenSook/i-said-duck/releases).

## Check privacy

[Try to peek](https://i-said-duck.stephensookra.workers.dev/peek).

The test below catches a planted leak, then checks that nobody sees another seat's arrow before the coach shows them all.

    pnpm install
    pnpm --filter server exec vitest run test/secrecy.test.ts

## What is not there yet

<!-- not-there-yet:start -->
- **The film**.
- **Match data on the open site**. Judges get a private link.
- **Sessions with people**. No coach or team.
- **Live rooms on several devices**. The pages join the room server. Scripts played on a real iPhone and two real Android phones. Nobody played live yet.
- **Most work ran outside JetBrains tools**.
<!-- not-there-yet:end -->

## What we do not claim

- [Counts](docs/METHOD.md) show whether habits held in later matches. We make no predictions.
- Arrows cannot show who understood. Nobody tested if rewording helps.
- Throws show where the player stood. The landing spot is unknown.
- No person has checked the pairs of similar rounds, marks or map floors.
- The iPhone app has not run on a real iPad. Neither app has had screen reader testing.

**The arrow reader missed its goal.** It agreed with the marker in 24 of 30 cases, and we wanted 26. The marker was an AI agent, not a person. The made-up cases were drawn, marked and scored on Dec 26, 2026.

Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.

<details>
<summary>VALORANT category. Open these made-up links before the private one. 9 work, 3 partly work, 0 not done.</summary>

[Category](https://cloud9.devpost.com/details/submission-specifics), read on Dec 25, 2026.

Request | [Habit map](https://i-said-duck.stephensookra.workers.dev/habits)
---|---
"Analyze opponent data to visualize where specific abilities are used" | Works. [Filter spots](https://i-said-duck.stephensookra.workers.dev/habits) by team, map, side and ability.
"followed by recon, smokes, reactive stall, and flashes" | Partly. Devices show where the player stood. See [where recon starts](https://i-said-duck.stephensookra.workers.dev/habits?team=Lanterns&map=courtyard&side=defence&ability=recon-bolt) and counts for other abilities.
"how often a team buys or possesses the weapon" | Works. [Operator](https://i-said-duck.stephensookra.workers.dev/habits?ability=Operator&side=defence) and [Odin](https://i-said-duck.stephensookra.workers.dev/habits?ability=Odin&side=defence) rounds held, kept or new. A pickup looks like a buy.
"visually map where they set up on defense" | Works. [Early positions](https://i-said-duck.stephensookra.workers.dev/habits?ability=Operator&side=defence). One map shows where they stood early. The table counts how many moved, and when.
"whether Operator possession tends to shift between players or agents" | Partly. Counts [main holder and agents](https://i-said-duck.stephensookra.workers.dev/habits?ability=Operator&side=defence), never names a player.
"filter findings by opponent team, map, player, agent, composition, patch, side, weapon, or specific ability" | Partly. [More filters](https://i-said-duck.stephensookra.workers.dev/habits?habit=teapots-courtyard-defence-turret&agent=killjoy). No player filter. We count teams.
"heatmaps that utilize color gradients" | Works. [Darker spots](https://i-said-duck.stephensookra.workers.dev/habits?habit=geese-pondside-alarm) show more rounds.
"Surface sample size, number of rounds/matches analyzed, event frequency, or other supporting evidence" | Works. [Every round](https://i-said-duck.stephensookra.workers.dev/habits?habit=lanterns-courtyard-defence-trapwire&table=1&later=1) and **How sure is this**. Ability habits show their rounds, dates and matches. Operator and Odin show totals.
"suggest data-backed ways Cloud9 could respond" | Works. [What attackers used nearby](https://i-said-duck.stephensookra.workers.dev/habits?habit=geese-pondside-alarm), then **Practise this**. It never says that an answer wins.
"identify our own recurring or potentially predictable tendencies" | Works. Choose [Us](https://i-said-duck.stephensookra.workers.dev/habits?view=us) for how often we used the same spot.
"at least one useful, data-backed tactical insight for Cloud9 and show supporting evidence" | Works. With the private link, the [habit map](https://i-said-duck.stephensookra.workers.dev/habits) opens on one, with counts and dates.
"Instead of a chat-bot prompt format" | Works. [Map filters](https://i-said-duck.stephensookra.workers.dev/habits). No chat box.

</details>
