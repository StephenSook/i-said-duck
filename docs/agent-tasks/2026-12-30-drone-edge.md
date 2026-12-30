# A drone at the edge of its reach is too close to call

Agent: Codex, outside Air. Date: 2026-12-30.

## The task
Only a drone clears a device. The reader works out how sure it is with every ability counted. With two smokes at the spot, a drone near the edge of its reach could move 0.2 metres and flip the answer, and the page still gave a definite verdict. A bot found this on our pull request.

## The rule
When the coach has not corrected us, we make the spot 1 metre bigger and 1 metre smaller, and count only drones. If a marked answer changes, the page says "Too close to call." A drone that cannot change an answer does not matter.

## After the agent
- It wrote contracts/src/droneReach.ts, which copies the maths of core/geometry/src/shape.rs, and the same rule for both phones.
- It could not run the Android, server or browser tests. We ran them.
- When a reading is not sure, every page now says "Too close to call." and leaves out the line about the smoke.

Commits: 25a572446440
