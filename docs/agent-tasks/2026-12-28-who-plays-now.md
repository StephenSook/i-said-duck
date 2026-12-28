# Same team means up to its newest match

I worked outside Air. Claude Code did this one alone, because the check needs the match data, which stays on one computer.

## Why

Before any real count is shown, we looked through the private tables for impossible values and old line-ups. The tables held up: ten players and five different agents in every round we keep, the right side for each team, and no counted device from somebody who was not there.

The line-ups did not. We compared the five players of the early matches with those of the later ones, and stopped there. A team can change its players after that, and the page still said "They still do it often."

## What changed

- The build now also looks at the team's newest match on any map, and at the player who set the device most often.
- "Same five" needs the same five in all three. An example for a drill needs at least three of the same players between any two of them, the same team name, and the player who set the device. A review bot found that the first version missed a team that swapped two players twice.
- If the players or the name changed, the page says "It was still there." and "But the team name or the five players changed. Look again before you plan on it."
- The counts are the same as before. Only the words about the team changed.

## Checks

- One new test for the build and one for the words, both seen to fail first. All Python tests, the lint and the website tests passed.
- The example for the film still fits, with the same five players.

## Not checked

- A player who sits out one match looks like a player who left. The page then asks for another look, which is the safe side.

Commits: 28e918640345
