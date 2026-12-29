# A robot finger that draws like a beginner

Junie wrote this in two jobs. Claude Code read both and ran the script again.

## Request

Make a robot finger with a shaky hand that draws on our made-up maps (`madeUp: true`) with the same code as the drawing page. Count how often the line stops far from the finger. Change nothing on the pages yet.

## What happened

- **First job: 0 of 207 tries got stuck.** We did not accept that number. The job said every attacker's dot. The script started from one dot on each map.
- **Second job: 843 of 11,430 tries got stuck,** all on the map Pondside (843 of 9,360). No line touched a wall. 268 took the long way.
- The finger crossed a big wall, and the way around was longer than our limit. That limit stays, because a line must not run off on its own. The fault was ours in another place: the page stopped the line and did not say why.

## After the agent

- Codex added a message for that moment: docs/agent-tasks/2026-12-29-stuck-line.md. In the same count, all 843 stuck tries now get it.
- Junie said that one test was not seen to fail first, and that it left out a finger that lifts halfway. The page starts a new line then.

Commits: 4dbeb9c44bd6, 0e9a1161e392

## Not checked

This is a script. It is not a person with a shaky hand.
