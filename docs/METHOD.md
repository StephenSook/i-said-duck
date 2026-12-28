# How we count

This page says how the numbers are made. It holds no real counts, teams or players. Every example below is made up.

## What a habit is

A habit is one device that one team keeps putting in one spot on one map. We count devices that stay where they are put, such as a turret, an alarmbot or a trapwire.

1. Take one team, one map, one side and one device. We always count the whole team, never one player.
2. Take every round on that side where the team had the agent with that device. A round counts even if the device was never used.
3. Put the team's matches on that map in order. The newest third, rounded down and at least one, is "later". The rest is "early".
4. In the early rounds, find the busiest spot. For each use, count the early rounds with a use within 3 metres of it. The highest count wins. A tie goes to the use that came first.
5. A round is a hit if the team used the device within 3 metres of that spot. Exactly 3 metres counts. Two uses in one round are one hit.
6. Count the later rounds with the same spot. The spot never moves.
7. Count the other teams the same way, with the same spot, in matches that began before our later matches.

It is a habit when all of these are true:

- at least 30 early rounds, over at least 2 matches
- at least 10 later rounds
- hits in at least 40% of early rounds
- an early rate at least twice the other teams' rate

A match starts when its series starts. A series can hold more than one map.

**Made-up example.** From Jan 10 to Apr 10, 2030, the Teapots set a turret by the pond in 30 of 60 early rounds. Other teams did it in 20 of 400 rounds over the same dates. That is 50% against 5%, so it is a habit.

## Does it still hold?

- **Alive:** the later rate is at least 40% and still at least twice the others.
- **Dead:** the later rate is 10% or less.
- **Unclear:** everything else.

If the Teapots did it in 0 of 20 later rounds from May 10 to Jun 10, 2030, the habit is dead. The page strikes out the old number and shows the new one.

## Setups that come late in a round

Some devices are set after second 40. A round that ended before then never had the chance. If the middle first-hit second of a habit is after 40, we count only rounds that were still being played at that second. This is true for early, later and other teams. Whether there are enough rounds to test is decided before this step. The habit must then pass the limits again.

## Counted twice

A second program counts everything again. Another model wrote it from this page, before it saw our code. A check compares the two on 200 made-up seasons, and they must agree on every case. The first time, they did not: we had left out some uses that were exactly 3 metres away. That is fixed. Both hand checks are in `data-build/second/FINDINGS.md`.

## What we leave out

The build counts the rows each filter drops, also when a filter drops nothing. The numbers stay private for now. They appear here when the entry opens.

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

- **Range.** Beside each early rate is a 90% range. It says where the team's early rate sits. It does not say what the team will do next. There are two ways to make it, and each number says which one it used. See "Two ways to make the range" below.
- **Thin.** A habit is thin when it stops being a habit without the match that gave it most hits.
- **Counted again.** We count each habit again with a spot of 2 and of 4 metres, and with the cut moved one match earlier. If the answer changes, the page must say so.
- **Luck.** We test many cases, so some look special by luck. We ask how likely each count is if the team were like the others. Then we correct for every case we tested, with the Benjamini-Hochberg method at 5%. We do this three times: by round, by team in each match, and by match. The last two are stricter. Fewer habits pass them, and those are the honest ones to quote. A second script does the whole check again from the SQL count, with no shared code. If one case differs, it fails.
- **Same team?** We compare the five players who played most in the early rounds with those in the later rounds. A new name or a changed five is marked.
- **Two counts.** The same rule is written twice, once in Python and once in SQL, with no shared code. If one case differs, the build stops.
- **No comparison, no number.** If no other team played that agent on that map before the cut, the build stops.

## Two ways to make the range

**The simple way.** We lean on what the other teams do at that spot, so a small sample moves towards them. This is shrinkage with a beta-binomial. It treats rounds as separate, but rounds in one match are alike.

**The model.** `data-build/model.stan` groups rounds by match. It learns how alike the matches of one team are. It also learns from the other teams, the device and the team's other setups.

A model is easy to fool yourself with, so it had to earn its place:

1. We wrote the plan first and saved its fingerprint. The plan says what is predicted, how it is scored, which matches are held back and when the model may be used.
2. The model sees early matches only.
3. It must pass its own health checks. The sampler must not get stuck. Seasons made up by the model must look like the real early one.
4. We score three methods on the later matches, once: the plain rate, the simple way and the model. The score is the log score, which punishes a method that is sure and wrong.
5. The model is used only if it beats both of the others, on all tested cases and on the habits, and by more than chance.

If it does not win, the simple range stays and this page says so. The scores of all three appear here when the entry opens. The model was made for defence. Attack habits always use the simple range.

**Made-up example.** The Teapots did it in 30 of 60 early rounds. In one match they did it 12 times out of 12, and in another 0 out of 12. The simple way sees 60 separate rounds. The model sees that whole matches differ, so it trusts those 60 rounds less.

**A range can sit below the team's own early rate.** Both ways do this. We pick the spots that look busiest, so part of a high early rate is luck, and the range leans back towards what is normal. The page must say this in words when it shows such a range beside the count.

**What the model does not know.** It does not know that a team can drop a habit on purpose. That is why we count the later matches and show them.

The fitted model never leaves the Mac it was made on.

## What the attackers did

For each habit we look at rounds where any team had the same device in the same spot. An answer is an ability used by an attacker who

- used it after the round went live and before the plant
- stood within 25 metres and aimed within 30 degrees of the spot, or stood within 6 metres of it

We need 3 rounds in 2 matches. The rounds we divide by are those where the attacking team had that agent.

The data says where a player stood and aimed. It does not say where a throw came down. So the page says "used from here", never "landed here". It says "used by so many teams", never "this wins".

We count an ability only when a player sends it out or places it where they look. We leave out:

- anything placed on the map screen, such as Sky Smoke and Guided Salvo
- moves of the player's own, such as Tailwind and Gatecrash
- heals, revives, boosts and weapons
- areas around the player, such as Lockdown and NULL/cmd
- Seekers, because they chase the closest enemies by themselves
- M-pulse, because the data does not say if it was the healing or the stunning kind

Some Blast Packs are thrown only to jump. The data does not tell those apart, so they are counted.

## Operator and Odin

We show where the holder stood in the first 40 seconds, in squares of 1 metre. "Kept" means the same player had the weapon last round and lived. Everything else is "bought", even if a teammate handed it over, because the data does not tell these apart. "Moved" means more than 5 metres between second 0 and 20, or between 20 and 40. No player is named.

## Frozen rounds

A round is frozen at second 8, 10 or 12. We fixed these three before we looked at any pair. Both rounds of a pair stop at the same second. A round is refused unless

- both teams had full money
- it was five against five, and nobody had died yet
- all ten players were seen in the last 2 seconds

Only the five attackers are shown. An enemy is shown only if somebody marked that enemy as known in that round. Positions are rounded to 1 metre. The id of a round is scrambled with a private key, so it does not lead back to the match.

A similar round always comes from another match. We match the five attackers of one round with the five of the other, so that the five distances together are as small as possible. Seat 1 in the second round is the player who stands nearest to where seat 1 stood in the first, and so on. We show the average distance and the worst seat. A pair is "close" when the average is 5 metres or less and no seat is more than 10 metres away. Pairs that are not close are shown with that warning. What people answered plays no part in the choice.

Some pairs show the same place with the device and without it.

**The build never approves a pair by itself.** `scenes.py` writes one private page that opens from disk and needs no network. Somebody looks at both rounds, ticks the enemies the attackers could know about, and says which pairs are good. The page then writes the commands to run. An approval covers everything that would be published. If one place, time or mark changes, the pair is not approved any more.

The private list keeps who looked: a person, a coach or an AI agent. The first pairs were marked by an AI agent, Claude Code. No person has checked them yet. The match data does not say what a player saw or heard, so the agent followed one careful rule. It marks an enemy as known only when the data shows it. If the data cannot show it, the enemy stays hidden. It said yes only when all of this was true:

- the pair is close, and we are sure which floor every player is on
- the habit is steady, and does not rest on one strong match
- no enemy stands within 20 metres of an attacker in either round, so nobody is likely to have been seen

If nobody went to the spot in that round, the entry time is the usual time over all teams, and the suggestion says so. The drawing stops 9 to 12 seconds after the entry. A private key picks the exact number for each round, so nobody can work the entry time out from it before the reveal.

## Running speed

The feed gives each player's speed about five times a second around each ability use. A running player moves at a few fixed speeds, so the samples pile up in sharp peaks. The lowest peak is the normal speed, with a rifle out. The highest is the top speed, with a knife out. We leave out slower feeds, jumps, falls, stairs, the 5 seconds after a dash or teleport, and the one agent who can sprint.

## Maps

One map unit is 1 metre. The point 0,0 is the top left, and y goes down. Every map uses the same turn, and only its box is different. We worked the turn out from the axes of the game. Nobody has checked it by eye against the game yet.

The floor shows only squares of 1 metre where three or more different players walked. Walls, doors and place names are not in the data. They are drawn by hand.

On maps with floors above each other, the height of an ability use tells the floor. We look for squares where uses come from two separate heights, and take the height that parts most of them. A player has no height in the data. So we take the floor from uses close by, and mark it when we are not sure. `levels.py` lists ten uses for a person to look up in match video. Nobody has checked these floors by eye yet.

## Does the reader agree with somebody who only sees the picture

**24 agree out of 30. We wanted 26, so the reader missed its bar.** Drawn, marked and scored on Dec 26, 2026.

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
- For devices that are thrown, the spot is where the player stood. Our example habits use only devices that are put down close to the player.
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

`content/made-up/season/season.json` is a made-up season with five planted habits and three traps. `planted.json` beside it says what they are. The tests must find those five and nothing else.

To build from match data you need your own licence for it. Set three variables: `DUCK_RAW` for the match files, `DUCK_DATA` for the tables built from them, and `DUCK_OUT` for a private folder outside this repo. The build refuses to write inside the repo. This repo does not make the tables. `data-build/made_up.py` lists the columns they need. Then run these in order:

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

`fit.py` needs the plan and its fingerprint in the private folder, and it scores only once. Leave both lines out and the simple range is used. `contract.py` checks every file against `contracts/src/types.ts`. `facts.py` writes one private file with every number the page needs, each with its count, dates, patch and matches.
