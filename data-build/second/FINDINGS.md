# Hand checks

madeUp: true

Seeds 0 through 199 each have 720 rounds. The smallest season in the
sweep for each difference is therefore a tie. The table gives the first
seed. Counts overlap when a changed spot also changes a later count.

| Difference | Initial cases | First seed | Revised cases | First seed |
| --- | ---: | ---: | ---: | ---: |
| Centre | 30 | 16 | 40 | 12 |
| Early | 13 | 16 | 23 | 12 |
| Later | 5 | 16 | 8 | 61 |
| Other teams | 34 | 0 | 48 | 0 |
| Range | 1000 | 0 | 4 | 39 |
| Round luck | 295 | 1 | 23 | 15 |
| Team in match luck | 17131 | 0 | 41 | 13 |
| Match luck | 13918 | 0 | 42 | 0 |
| Answers | 502 | 0 | 0 | none |
| Cases | 28800 | | 28800 | |
| Equal | 10533 | | 28691 | |

The initial run used a23a947, including the independent counter from
813d12d. The revised comparison also checks the full steadiness counts
and states and separates answer windows. Neither sweep found a different
habit or later state. All 1000 planted habits qualified. The revised
comparison still fails, with 109 unequal cases. No first-counter files
were changed.

## Where the original independent counter was wrong

* Seed 16. The ninth early use covers itself and one other early round.
  It also covers one later round. The 31st covers itself and two early
  rounds. In tenths of a metre the two squared distances are
  13 squared plus 17 squared = 458, and 24 squared plus 18 squared = 900.
  Both are within 900. The 31st wins three to two and covers no later
  rounds. My first search lost the edge hit. The first program was right here.
* Seed 0. The first planted habit has 30 hits in 48 rounds, across four
  early matches. The peer hit counts are 1, 3, 3, 4 and 6 in 48 each.
  A fixed prior discards how spread out these counts are. I adopted the
  fitted prior for compatibility. The written method alone does not
  prescribe a strength. For luck the same example has 17 peer hits in
  240 rounds but only eight peer matches with a hit in 12 matches.
  Four successes in four matches has tail probability (8/12) to the
  fourth power. My clustered variance test answered a different question.
* Seed 1. With two hits in 48 and two in 288 peers the one-sided tail is
  1 minus (143/144) to power 48 minus 48 times (143/144) to power 47
  divided by 144. About 0.04407 exceeds the pooled cutoff at rank 116
  of 144 but fits the side cutoff at rank 67 of 72. I pooled sides.
  The method leaves the correction family open. The build uses each side.
* Seed 0. Two response totals of three and four split into windows of
  one plus two and two plus two. No window reaches three. My initial
  grouping counted both. The written method leaves the time grouping
  and the choice of rounded or precise spot open. I adopted the first
  program's display windows and rounded spot.

## Where the first counter was wrong

The following are the earliest examples of each remaining difference.
A tiny change in binary arithmetic can move a use across an inclusive
edge. In all these geometry examples 18 squared plus 24 squared is
exactly 30 squared in tenths of a metre. Counting it is required.

* Seed 0. One peer hit in 240 rounds becomes zero in the first program.
  The computed distance there is 3.0000000000000013 metres. With the hit
  there is one success in 12 peer matches. Two or more successes in four
  have probability 1 minus (11/12) to the fourth minus 4 times (11/12)
  cubed divided by 12. About 0.03718 misses the corrected cutoff.
  The first program uses zero and accepts one extra match test.
* Seed 12. The 20th candidate covers three early rounds including the
  edge. The fourth covers two. Dropping the edge creates a tie and
  wrongly promotes the fourth. That also loses one of two peer hits.
* Seed 13. The boundary hit raises peer successes from one to two in
  22 team matches. For two or more in four the tail moves from about
  0.01166 to 0.04378. The latter exceeds 0.05 times 57 divided by 72.
  The correct total passing is 56. In the match family the change moves
  the last passing rank from 54 to 41, affecting twelve more cases.
* Seed 15. One peer hit in 288 instead of zero makes the probability
  of at least one in 48 equal to 1 minus (287/288) to power 48.
  About 0.15376 is above even the uncorrected limit.
* Seed 61. Two early candidates each cover two rounds. The eighth
  includes an edge hit and precedes the 16th, so the eighth wins.
  It has one later hit in 12 and one peer hit in 288. Choosing the
  16th gives zero later hits and two peer hits.
* Seed 39. This is numerical fitting, independent of distance.
  Early hits total 26 in 48. Peers contribute 1, 1, 3 and 5 hits in
  60 each and 5 in 48. Include the half hit in one extra round.
  As a separate check I wrote the two likelihood score equations using
  sums of reciprocals for the integer observations. Each hit term sums
  1/(a+i) for i from zero through hits minus one. Subtract the analogous
  sum for all trials at a+b. The second equation uses misses and b.
  Use digamma differences for the half observation. I solved the equations
  numerically and checked both residuals below 0.000000000001.
  Shapes 7.75335736 and 133.77759573 give a posterior with 26 and 22
  added. Its lower endpoint is 134.49733 thousandths. Round to 134,
  as the independent counter does. The first program gives 135.
  The other three endpoint differences were not individually refitted.

## After the repair

The first counter now counts a use exactly on the edge. The two programs give the same
answer for all 32,906 cases of 200 made-up seasons. This includes both devices
and places where players stand to use an ability. madeUp: true. Run
`uv run python -m second.compare` in data-build to see it.
