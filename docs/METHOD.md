# How we count

This page says how the numbers are made. It holds no real counts, teams or players. Every example below is made up.

## What a habit is

A habit is a team using the same device near the same spot. We count where the player stood when using the device. The dot rounds that position to the nearest metre.

1. Take one team, one map, one side and one device. We always count the whole team, never one player.
2. Take every round on that side where the team had the agent with that device. A round counts even if the device was never used.
3. Put the team's matches with that agent on that map and side in order. The newest third, rounded down and at least one, is "later". The rest is "early".
4. In the early rounds, find the busiest spot. For each use, count the early rounds with a use within 3 metres of it. The highest count wins. A tie goes to the use that came first.
5. A round is a hit if the team used the device within 3 metres of that spot. Exactly 3 metres counts. Two uses in one round are one hit. The first hit sets the time group.
6. Count the later rounds with the same spot. The spot never moves.
7. Count the other teams the same way, with the same spot, in matches that began before our later matches.

It is a habit when all of these are true:

- at least 30 early rounds, over at least 2 matches
- at least 10 later rounds
- hits in at least 40% of early rounds
- an early rate at least twice the other teams' rate

A match starts when its series starts. A series can hold more than one map.

**Made-up example.** From Jan 10 to Apr 10, 2030, the Teapots used a turret by the pond in 30 of 60 early rounds across 5 matches. Other teams did it in 20 of 400 rounds over the same dates. That is 50% against 5%. With 20 later rounds from May 10 to Jun 10, 2030, this qualifies as a habit.

## Where the player stands

Search recon, smoke, stall and flash abilities separately from devices. Use the four lists in `answers.KINDS`. Take the agent from the recorded use and require the player and agent to match the team line-up. Keep uses before play assigned to that round. Drop uses after it ends.

- A shared start can look like a habit. Take each player's first living position from second 0 through 2. For ties use the first sample. Skip a use within 3 metres of at least three different players on that team at the start of that round. Do this before picking or counting a spot, including for other teams. Keep the round. Missing positions can hide a shared start.
- Use steps 1 to 7 and the same limits above. A moving player can use two charges from different places. Try each place, but give a spot only one hit per round. Use its first hit for the late rule below. The point tells us where the player stood at that instant. A separate dashed ring estimates where a throw came down, from the aim and the floor ahead, only when it passes a check against newer hits.
- Count one case per team, map, side and ability with an early candidate, enough rounds before the late rule and a comparison. Include failed cases. Apply the match chance check below to all four kinds together on each side. Keep device tests separate. For each passing spot repeat the search at 2 and 4 metres and with the cut one match earlier.
- Show only the rounded centre and totals. The count of rounds with any use includes uses at a shared start. Pondside has only totals for these abilities, so it has no standing search. A standing spot cannot start a practice round.

## Does it still hold?

- **Alive:** the later rate is at least 40% and still at least twice the others.
- **Dead:** the later rate is 10% or less.
- **Unclear:** everything else.

If the Teapots did it in 0 of 20 later rounds from May 10 to Jun 10, 2030, the habit is dead. The page strikes out the old number and shows the new one.

## Questions after the count

These checks never change the list of habits.

- **Watch time.** We add up the time from the start of play to the end of each counted round. We leave out buying time, breaks and the search for the right match.
- **Wider circle.** Keep the original centre and the other teams' eligible rounds. Count uses within 4 metres. If the early matches name events, keep only rounds from those events. With no matching rounds, show no comparison.
- **Full gear.** Keep the original 3 metre spot. Count early, later and other teams' rounds again. Both teams must have at least 17,500 in gear. Leave out unknown amounts.
- **After a won or a lost round.** Split the habit's own rounds by who won the round just before, in the same match and on the same side. The first round of each half has no such round, so we leave it out. We also leave out a round when the one before it is missing.
- **Could the gap be chance?** Compare only groups with at least 10 rounds each and flag gaps up to two standard errors using the combined hit rate. This is a rough guide because rounds in one match can be alike.
- **Cases tried.** The chance check runs once per side. Count every tested team, map and device on that side, including cases that failed the habit rule.
- **Another spot.** Keep the same team, map, side and ability. Search only rounds without a hit at the original spot. Use the same 3 metre rule and break ties by the first use. Divide by all eligible rounds in that period. We search early rounds first. For a stopped habit we also search later rounds, and say that we looked afterwards.
- **Similar habits.** Take every tested habit on the same map and side with the same kind of ability, across all season teams. Include the selected habit. Count only alive habits as still there. Keep unclear habits in the total. Show the later dates and require at least 3 habits.
- **Other teams.** Split the pooled comparison by team. Leave out each team with fewer than 10 eligible rounds. Count only teams with a strictly lower rate than the selected team's early rate. Ties stay in the total.
- **New spots.** Search the busiest spot in the later matches. Require 30 early rounds and 10 later rounds with the agent. Require zero early hits there. Apply the same frequency and other-team limits to the later rate. There is no earlier setup time to use for a short-round cutoff. We chose the spot afterwards, so it still needs a test in fresh matches.
- **Watch first.** Pick the hit closest to the centre, a miss, a new opponent and the newest round left. Prefer newer rounds for ties. Skip missing choices and use each round once.

## Did our first pick come true?

1. Split each team's matches on each map and side before looking at devices. Keep the newest third for scoring, rounded down with at least one match. Keep simultaneous starts together. Use only each team's early rounds before the first scoring match for the team we are testing.
2. Find the busiest 3 metre spot for each device. Require 30 eligible rounds across 2 matches. Apply the late setup rule below. Put spots that pass the early habit rules first. Rank by the low end of the simple range, then by more rounds, then by device name.
3. For the same device, the plain guess takes the busiest spot across all teams in those early rounds. Count each round once. The first use breaks a tie.
4. Test both spots in the same later rounds, with the same agent and time limit. Require 10 rounds. Never replace a pick for lack of later rounds. Count short cases separately from teams with enough rounds but no early use.
5. Give each guess one point if the team used its spot in at least 4 rounds per 10. This tests repeated use. A shared spot can score too. Show the dates of the rounds scored.
6. The list on the page names approved teams only. If ten or more calls are left out of it, the page also shows the score of every team we counted.

## Setups that come late in a round

Some devices are first used near the spot after second 40. A round that ended before then never had the chance. If the middle first-hit second of a habit is after 40, we count only rounds that were still being played at that second. This is true for early, later and other teams. Whether there are enough rounds to test is decided before this step. The habit must then pass the limits again.

## Counted twice

A second program counts everything again. Another model wrote the original counter from this page, before it saw our code. A check compares the two on 200 made-up seasons, and they must agree on every case. The first time, they missed some uses exactly 3 metres away. That is fixed. Both hand checks are in `data-build/second/FINDINGS.md`.

## What we leave out

The build counts the rows each filter drops, also when a filter drops nothing. The numbers stay out of this repo, because they are counted from match data.

- matches the data marks as not valid
- rounds where the order of sides is broken
- uses that happened between rounds
- uses with no good position close in time
- events that the feed took back later
- positions of dead players. The instant of death counts as dead. A revived player comes back.

We keep uses that the feed marks as outside the grid, because they still have a good position.

Teams are joined by their id, never by name. A team can change its name, and two teams can share one.

A spot is flat, as seen from above. On a map with floors above each other, one spot can hold uses from two floors.

## How sure we are

- **Range.** The 90% range estimates the early rate. The private count records the method. See "Two ways to make the range" below.
- **Thin.** A habit is thin when it stops being a habit without the early match that gave it most hits.
- **Counted again.** We count each habit again with a spot of 2 and of 4 metres, and with the cut moved one match earlier. The private file records all three checks. When supplied, the map flags a change from either spot size or the earlier cut after you open the later matches.
- **Luck.** We test many cases, so some look special by luck. We ask how likely each count is if the team were like the others. Then we correct for every case we tested, with the Benjamini-Hochberg method at 5%. We do this three times: by round, by team in each match, and by match. We report separate totals for each way of counting. A second script does the whole check again from the SQL count, with no shared code. If one case differs, it fails.
- **More than chance.** The label uses the corrected check by match. As a separate season check, we shuffle team names within each map, side and agent. We mix rounds 200 times and then check 200 mixes that keep each team's rounds in a match together. Each time we split the matches again and pick the busiest spot again. The seed is 781.
- **Old notes.** We check the original spot 2 to 3, 4 to 7, 8 to 11 and 12 or more weeks after the last counted early match. In each group we watch only habits with at least 10 later rounds in that group. A habit still holds at 40% or more and at least twice the original other teams' rate. Different groups can cover different habits.
- **Shared spots.** Some setups reach 40% with enough rounds but fall short of twice the other teams' rate. The page lists up to five by early rate.
- **Same team?** We compare the five players who played most in the early rounds, those in the later rounds, and those in the team's newest match on any map. A new name or a changed five is marked, and the page then no longer says that they still do it. An example for a drill also needs the player who set the device to be in that newest match.
- **Two counts.** The same rule is written twice, once in Python and once in SQL, with no shared code. If one case differs, the build stops.
- **No comparison, no number.** For a tested spot, the build stops if no eligible comparison rounds remain.

## Two ways to make the range

**The simple way.** We lean on what the other teams do at that spot, so a small sample moves towards them. This is shrinkage with a beta-binomial. It treats rounds as separate, but rounds in one match are alike.

**The model.** `data-build/model.stan` groups rounds by match. It learns how alike the matches of one team are. It also learns from the other teams, the device and the team's other setups.

A model is easy to fool yourself with, so it had to earn its place:

1. We wrote the plan first and saved its fingerprint. The plan says what is predicted, how it is scored, which matches are held back and when the model may be used.
2. The model sees early matches only.
3. It must pass its own health checks. The sampler must not get stuck. Seasons made up by the model must look like the real early one.
4. We score three methods on the later matches, once: the plain rate, the simple way and the model. The score is the log score, which punishes a method that is sure and wrong.
5. The model is used only if it beats both of the others, on all tested cases and on the habits, and by more than chance.

Our model beat both simpler methods on later defence habits in private matches. You cannot rerun that test here, because the matches stay private. The result is on `/how` while the site shows real matches: it also says how often each range missed. We use the model for defence and the simple range for attack.

**Made-up example.** The early rounds ran from Jan 10 to Apr 10, 2030. The Teapots did it in 30 of 60 early rounds. In one match they did it 12 times out of 12, and in another 0 out of 12. The simple way sees 60 separate rounds. The model sees that whole matches differ, so it trusts those 60 rounds less.

**A range can sit below the team's own early rate.** We pick the busiest spots. A high count can partly reflect luck. Both methods can pull the estimate towards what other teams did.

**What the model does not know.** It does not know that a team can drop a habit on purpose. That is why we count the later matches and show them.

The fitted model never leaves the Mac it was made on.

## What the attackers did

We look only for defence habits when counting nearby attacker uses. We include any defending team that used the same device within 3 metres on the selected floor. An attacker must use a listed ability from the start of play until just before the plant. The attacker can use it before the device is set.

We count a use when the attacker stood within 25 metres and aimed within 30 degrees of the spot. We also count uses within 6 metres even when facing away.

We need 3 rounds in 2 matches for the same ability and time group. We divide by the setup rounds where the attacking team had that agent. One letter marks one example position. The count cannot tell us what the attacker meant to do. Any landing ring is an estimate checked against the first player hurt by each throw.

The side-by-side counts use only the named defending team's eligible rounds. Both groups need the same attacking teams with the agent, on the same map, under the same time and aim rules. We show a comparison only with at least 10 rounds in each group. It says nothing about what worked.

The list in `answers.py` includes Dark Cover. It leaves out Sky Smoke and Guided Salvo.

Some Blast Packs are thrown only to jump. The data does not tell those apart, so they are counted.

## Operator and Odin

We count one starting holder per team and weapon each round. If several qualify, we take the one who held it most often on that map and side. We need 5 rounds with the weapon across 2 matches. One map combines the first 40 seconds. It shows metre squares visited in at least 2 rounds.

For the Operator, split all matches on that map and side at the newest third. Find who held it most often in each part. Count later Operator rounds with a different player from the early main holder. A tie in either part leaves the change unclear. With no early leader or no later Operator rounds, there is no count. Only totals and dates leave the count, with no player labels.

We count a weapon as kept when the same player had it last round and survived. The count resets at half-time and each extra round. Other rounds can include handoffs and pickups. We cannot count purchases.

We compare the first position by second 2 with the last through second 20. Then we compare that last position with the last one after 20 through 40. A gap of more than 5 metres counts the round once, even if both gaps qualify. A missing position can hide a move. We report incomplete checks separately unless we already saw a move.

## Frozen rounds

A round is frozen at second 8, 10 or 12. We fixed these three before we looked at any pair. Both rounds of a pair stop at the same second. A round is refused unless

- each team had at least 17,500 in gear
- it was five against five, and nobody had died yet
- all ten players were seen in the last 2 seconds

Only the five attackers are shown. An enemy is shown only if somebody marked that enemy as known in that round. Positions are rounded to 1 metre. The id of a round is scrambled with a private key, so it does not lead back to the match.

A similar round always comes from another match. We match the five attackers of one round with the five of the other, so that the five distances together are as small as possible. One seat may get a player farther away than its nearest match. We show the average distance and the worst seat. A pair is "close" when the average is 5 metres or less and no seat is more than 10 metres away. Pairs that are not close are shown with that warning. What people answered plays no part in the choice.

Some pairs compare a recorded use near the spot by the freeze with a round without a recorded use there.

**The build never approves a pair by itself.** `scenes.py` writes one private page that opens from disk and needs no network. Somebody looks at both rounds, ticks the enemies the attackers could know about, and says which pairs are good. The page then writes the commands to run. An approval covers everything that would be published. If one place, time or mark changes, the pair is not approved any more.

The pair names the reviewer as a person, a coach or an AI agent. An old file may leave this unclear. The first pairs were marked by an AI agent, Claude Code. No person has checked them yet. The match data does not say what a player saw or heard, so the agent followed one careful rule. It marks an enemy as known only when the data shows it. If the data cannot show it, the enemy stays hidden. It said yes only when all of this was true:

- the pair is close, and we are sure which floor every player is on
- the habit is steady, and does not rest on one strong match
- no enemy stands within 20 metres of an attacker in either round, so nobody is likely to have been seen

Entry means the first time we saw an attacker within 6 metres after the freeze. We round to whole seconds and keep entries from 3 to 30 seconds. If we saw none, we use the middle qualifying time on this map from matches before both this match and the later matches. Without an estimate we drop the round. The drawing stops 9 to 12 seconds after entry.

## Running speed

We look for speeds that show up much more often than nearby speeds. The lowest sharp peak gives the normal speed. The highest sharp peak is our usual top speed.

We skip slow feeds, the sprinting agent and samples with a vertical speed of at least 0.01 metres a second. After a move listed in `speed.py`, we skip that instant and the next 5 seconds.

## Maps

One map unit is 1 metre. The point 0,0 is the top left, and y goes down. Every map uses the same turn, and only its box is different. We worked the turn out from the axes of the game. Nobody has checked it by eye against the game yet.

We start with metre squares where at least 3 different players walked. The outline skips small holes and islands. Walls, doors and place names are not in the data. They are drawn by hand.

We estimate the floor from the height of an ability use. Without a height or a floor cut, we use floor 0. We look for squares where uses come from two separate heights, and take the height that parts most of them. A player has no height in the data. So we take the floor from uses close by, and mark it when we are not sure. `levels.py` lists up to ten uses for a person to look up in match video. Nobody has checked these floors by eye yet.

## Does the reader agree with somebody who only sees the picture

**24 agree out of 30. We wanted 26, so the reader missed its bar.** Drawn, marked and scored on Dec 26, 2026.

The reader counts any ability used at the spot. Only a drone used there in time counts as clearing the device. A smoke or a flash still counts as spending an ability there.

So the coach has the last word. In solo and practice rounds, on the website and both phone apps, "I read it differently" replaces our reading. Our own reading stays on the page beside it. In live rooms, the coach can also correct the reading after the arrows appear and before writing the last line.

Giving the most common practice answer every time gets 6 of 30. Picking one at random gets 2.1 of 30 on average.

Both guesses use only the ten tuning marks to pick an answer. The most common mark appeared three times, with no tie. If marks tie, we report the lower score on the sealed drawings. For the random guess, we compared each of the ten marks with all 30 sealed marks. We counted 21 matching pairs and divided by ten. Run `pnpm reader:count` to repeat the count.

An AI agent did the drawing and the marking, not a person. It drew 40 made-up situations in our marking page and marked each one from the picture. It had not seen how the reader decides. Each mark says who gets there in time, who uses an ability there, how many different plans there are, and whether the marker is sure. The reader agrees only if all of those parts are the same.

Ten cases were for tuning, and 8 of them agree. The other thirty were sealed before we compared them. We sort the SHA-256 hash of `duck-marks-v1:` plus the number of each case, and the lowest ten are for tuning. A dated fingerprint shows if a mark changed later. We did not change the reader between the drawing and the score.

What went wrong with this test:

- Two questions were asked a second time. Our first instructions added words that the page does not have. We saw this in the ten tuning cases, before we compared the thirty. Four answers changed. With the first answers, 25 of the 30 agree, and 6 of the 10. `reader/cases/first-answers.json` keeps them.
- The marker's first report named its unsure cases and some of its answers. So the thirty were not fully sealed from us.
- The same agent drew the paths and marked them, so it knew what each drawing was meant to show.

What we saw afterwards, so it is a lead and not a result: in 33 of the 40 cases the reader was sure. In all 33 it named the same players as the marker. It named different players in three cases. In all three the path ended at the edge of the ring, and both had said they were not sure. The arrowhead was drawn past the end of the path, which made a runner outside the ring look inside. That is a fault in the drawing, not in the reader.

These thirty are now used up. The next check needs new drawings, made and marked by people.

## What others found about short instructions

We looked for a study of our exact question: one short instruction, several people at once, and how many of them took it differently. We did not find one. These come closest. None of them is about this game. We read each page on Dec 27, 2026.

| Field | What was tested | What came out |
|---|---|---|
| [Army, 2000](https://coloradofirecamp.com/safety-drill/commanders-intent-study.htm) | Four commanders each gave a written plan to four leaders under them. Then two surprises came | 17 of 32 answers matched what the commander meant |
| [Speech, 2002](https://mdl.uchicago.edu/research-content/keysar-2002-speakers-overestimation-of-their-effectiveness.md) | People read out sentences that can mean two things | Listeners got 61%, and a coin gets 50%. When a listener had it wrong, the speaker thought it was right 46% of the time |
| [Hospital, 2010](https://pubmed.ncbi.nlm.nih.gov/20142285/) | One doctor hands patients over to the next. Summary only | The most important point did not get across 60% of the time, and the sender believed it had |
| [Judo, 2008](https://pmc.ncbi.nlm.nih.gov/articles/PMC3761889/) | 58 athletes repeat what their coach just told them. Summary only | The more ideas in the talk, the less of it came back |
| [Hospital, 2014](https://pubmed.ncbi.nlm.nih.gov/25114268/) | Say it back, in 88 practice emergencies. Summary only | Doctors who said it back were about 8 times as likely to know it later |

**Some of it goes against us.**

- [Pilots, 2006](https://www.faa.gov/sites/faa.gov/files/data_research/research/med_humanfacs/oamtechreports/200625.pdf): saying it back did not catch much. Pilots said 93.8% of messages back correctly. When they did not, the controller corrected 8% of them.
- [Operating rooms, 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12597367/): saying who should do it made no clear difference on its own, 86% done against 81%. Our hint says "Say who". It helped together with saying it back.
- [Trauma teams, 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4735161/): when the leader asked for a reply, the team decided sooner. When the others did it, the team decided later. More talk is not always better.
- [Tennis pairs, 2009](https://pubmed.ncbi.nlm.nih.gov/19650394/) and [an esports study, 2025](https://pubmed.ncbi.nlm.nih.gov/40882969/): the better teams talked more, not less. Both are about players in the match, not about a coach.

So we do not say that shorter is better, or that naming a seat fixes a sentence. We show the coach what five people took from it, before the match.

## What we cannot say

- We see where a device was used, not whether it worked.
- Some feeds record once a second. The page marks them.
- For every device, the dot shows the player's position. The device may be elsewhere.
- A habit says what a team did. It does not say what the team will do next. The range is about the early rate. It is not a forecast.
- We test the words, not the movement.

## Run it

The tests need no match data:

```
cd data-build
uv sync --locked
uv run pytest
```

Three of the tests fit the model on made-up rows. They need the Stan program, version 2.40.0, and are skipped without it. Install it once with `uv run install_cmdstan --version 2.40.0`. Set `NEED_STAN=1` to make a missing Stan a failure and not a skip.

`content/made-up/season/season.json` has five defence habits, six attack habits and three traps. The tests must find only the eleven habits in `planted.json` beside it. Both files say `madeUp: true`.

To build from match data you need your own licence for it. Set three variables: `DUCK_RAW` for the match files, `DUCK_DATA` for the tables built from them, and `DUCK_OUT` for a private folder outside this repo. The build refuses to write inside the repo. This repo does not make the tables. `data-build/made_up.py` lists the columns they need. Before `scenes.py`, save which habits to review in `$DUCK_OUT/examples.json` ([the form](SEASON-PAGE.md)). Run these in order:

```
uv run python replay.py
uv run python replay.py alive
uv run python check_counts.py
uv run python luck_again.py
uv run python speed.py
uv run python floor.py
uv run python levels.py
uv run python fit.py early
uv run python fit.py score
uv run python build_all.py
uv run python scenes.py
uv run python contract.py
uv run python facts.py
```

`fit.py` needs the plan and its fingerprint in the private folder, and it scores only once. Leave both lines out and the simple range is used. `contract.py` checks the files against `contracts/src/types.ts`. For `weapons-main-player.json` it checks only the number of rows. `facts.py` writes one private file with every number the page needs, each with its count, dates, patch and matches.
