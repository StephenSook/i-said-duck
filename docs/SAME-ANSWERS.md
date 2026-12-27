# Same answers from the same walk

Use [round.json](../reader/cases/shared/round.json) in all three test suites. Everything in it is made up (`madeUp: true`). Read the scene, routes and walls from `content/made-up`, and speeds and limits from `contracts/constants.json`. Unless specified, leave at zero on level zero with no ability. Mark one person clearing with an ability. A point is [x, y]. Round numbers start at 1.

## Reader changes for Rust

Use `reader/ts/read.ts` as the reference. Use double precision throughout. Keep display rounding out of the calculation.

1. In `metresToSpot`, return null for no path, zero for a start inside or on the boundary. Walk the segments in order. Skip zero length segments. For segment A to B and each polygon edge C to D, set v = B - A, e = D - C, w = C - A. The cross product is x1*y2 - y1*x2. If cross(v,e) is nonzero, test t = cross(w,e)/cross(v,e). Also test the projection dot(w,v)/dot(v,v) when C lies on the walk line within 1e-9 metres. This includes collinear overlap and a single corner touch. Test the endpoint too. Accept t within 1e-12 of [0,1], clamp and test A + t*v against the whole spot. The smallest accepted t gives distance already walked + t*length(v). Never rely on samples.
2. For `isSure`'s signed grow g, test both parallel offsets by adding and subtracting g*length(e) in the numerator. For each vertex also test its projection plus and minus sqrt(g*g - perpendicularDistanceSquared)/length(v). Ignore radicands below -1e-12, otherwise clamp to zero or higher. Keep only points in the signed offset polygon, allowing 1e-9 metres for rounding. In `shaken`, scale the same seeded endpoint shift by cumulative distance divided by total length, zero on a stationary path. Index-based shifts change when a straight line gains a point.
3. The new distance feeds `arrivalOf`, `timing`, `meets` and `isSure`. It can change arrival, seats and owner by entry, open time, go-around goals and confidence. No change to ability range, groups or speed. Arrival is leaveAt + distance / runSpeed on the spot level. Count arrivals through entryAt + 1e-9 for ownership. A timely ability closes the window at entry. Otherwise take the earliest first arrival after entry or first arrival of a route ending inside, subtract entryAt and clamp to [0, openWindow]. A pass before entry that ends outside does not cover it.
4. In `isUsable` and the answered check in `meets`, accept length >= minPath - 1e-9 metres. This gives a player the metre when hypot rounds down by a few bits. Keep the unrounded length for timing. A deliberate stay remains one point at zero seconds. `moves` rows give start x/y, end x/y and acceptance. The one below the allowance is too short.

In `crossing`, insert the extra point before the last one. Both paths arrive at 9.60993 s and leave 1.60993 s open to five decimal places. Neither hits a wall. Check each whole second by clamping (second - leaveAt)*runSpeed to the walk length. All three suites also check 3,000 seeded subdivisions each.

The 40 marked drawings keep every verdict. Against the previous reader the largest time difference was under 0.000000003 s. A separate table exercise changed on pond-1. Seat 3 on Low road crosses at 8.593242315 s and Seat 4 at 8.618914004 s. The old samples missed both and waited for Seat 2 at 11.403063005 s. The table now says 0.59 s open instead of 3.4 s.

## Swift on iPhone and iPad

[SameAnswersTests.swift](../apps/ios/Packages/DuckKit/Tests/DuckKitTests/SameAnswersTests.swift) reads the shared file directly. Run `swift test --disable-sandbox --cache-path .build/cache` in `apps/ios/Packages/DuckKit`.

At reveal, `Shown` stores the reading and its three-way result. The table and the card reuse them. The coach's latest marks carry over even when she repeats the words. The comparison still uses the last round that introduced its own words.

Kit paths below are relative to `apps/ios/Packages/DuckKit/Sources/DuckKit`. Screen paths are relative to `apps/ios/App/Screens`.

| File and function | Rule | Shared case |
| --- | --- | --- |
| Contract.swift, SceneRecord and Constants | Decode entryAt and spotLevel from the record, abilityReach and openWindow from constants. Add the marked goals to the sealed round and Shown. | crossing, ability, finish |
| Geometry.swift, Array of Point.distanceToSpot and Draft.arrival | Use the segment algorithm above at zero and at both signed offsets. Use point(at:) for ability placement and replay. A different endLevel cannot arrive or clear. | crossing |
| Usable.swift, Constants.fault(in:roundEndsAt:) | Replace the short check with `path.metres < minPath - 1e-9`. Keep hold handling first. | moves |
| Room.swift, check(_:start:) and lock | Keep the existing check over every adjacent pair. A wall refusal leaves the answer count at zero. | wall |
| Draw.swift, Draw.useAt and draft | Initialize useAt to 1.0. A walk uses the chosen destination by default, matching the marker and slider. Keep staying at 0. The untouched Drone stamp on The corner must clear by entry. | ability |
| Stroke.swift, move(to:) and Draw.swift, status | Keep path.count < most, including the starting dot. At the cap show "Point limit reached. Start a shorter line." For [input count, collected count, raw fault], alternate (6,6) and (7,6). Submit the raw path separately. The loops are scribbles through 600 and an oversized draft is empty. | points |
| Room.swift, send and Start.swift and ChangeWords.swift, body | Trim first. Use `sentence.utf16.count <= 200`. Rows are [text, UTF-16 units, accepted]. Show the choices under "Use my words". Keep refusals visible. Pass nonempty marked goals to send and keep them for the rewrite. | sentences |
| Room.swift, reveal and view | Use `shown.last(where: { $0.kind != .sameWords })` before appending. Compare normalized words with that round. For the revealed view search shown.dropLast() the same way. For writing search all shown. Zero in before means nil, otherwise use round-N. | series |
| SpotReading.swift, result and Reveal.swift, body | Check uncertainty first. Only a sure result can be met or missed. Say "All five are you" only when all five seats answered on this phone. | ability, finish, pond-2 |
| TableWords.swift, window | Put "Too close to call." before the open time or covered message on an uncertain round. | pond-2 |
| Room.swift, finish and LastPages.swift, WriteLastLine.body | Follow the decision below. Use the same line for the card and the share sheet. | finish, ability, pond-2 |
| Room.swift, next and Reveal.swift, body | After six reveals refuse next without mutation. Replace any further rewrite action with "Write the last line". | rounds |
| TableWords.swift, seconds | Round the shortest decimal representation half up to hundredths. Use a decimal point and strip trailing fractional zeros, then append " s". 1.005 becomes 1.01 s. | seconds, secondsWalk |
| Restore a saved game | Does not apply to iPhone or iPad. The app keeps drafts and rounds in memory and forgets them when it closes, as About says. | restore.pads, restore.rooms, restore.android |

## How both phones finish a practice round

Follow [goalResult, assignedSeat and lastLine](../web/src/local/lines.ts), [finish](../web/src/local/room.ts) and [LastLine](../web/src/ui/CoachForms.tsx). On Android, Room.kt keeps each shown round. Game.kt runs the reading and saved room replay off the main thread.

An ability on the spot level reaches if the point at its distance share is inside or within abilityReach of the spot. Its second is leaveAt + share*length/runSpeed. One clear requires exactly one reaching use by entry. Ignore requires an answer and no reaching use at any time. Go around also requires no arrival at any time. A stay is an answer. Never fill an absent seat.

Calculate the result once at reveal. Compare the number arriving by entry (none, one or many) and each mark at both spot offsets. Any change means uncertain. Otherwise use the seeded shakes. The result is uncertain if the fraction of shakes that change the arrival group exceeds `unsureAbove`.

| Result | Coach's choices | Finish |
| --- | --- | --- |
| Uncertain, even if a mark matched | Start with no seat and the box unchecked. | Accept one seat and the other fields, or an explicit open tick. |
| Met, sure with at least one match | Assign one seat. | Clear `leftOpen` even if sent. Require all four fields. |
| Missed, sure with no matches | Change the words or tick "Leave this open on purpose." | Refuse on `leftOpen` until ticked. |

On a sure round, suggest the only seat that arrived in time, or Seat 2 otherwise. A suggestion assigns no arrow. An open card needs no fields. Otherwise trim `who` for the check and ignore case. Accept only "Seat 1" through "Seat 5" with one space. Refuse any other value with "One person needs the job. Choose one seat." Then check the remaining fields for blank text.

For uncertainty, say "Too close to call." and "A small wobble in one arrow would change this, so we do not score it." Start the card and shared text with "The coach chose Seat 3." (use the chosen seat) or "The coach left the job open." Follow with "The drawing did not settle it." Then use the usual line, including the later count and dates in place of the job if the habit stopped.

The shared `finish` case covers a miss. CloseCallTests.swift and CloseCallTest.kt also use the made-up pond-2 table exercise (`madeUp: true`). Seats 1 to 4 choose Back yard, The corner, Low road and Middle gap. They leave at 0, 6, 2 and 4 seconds. Seat 5 stays. Nobody uses an ability. The same drawing is uncertain with either "One person clears it with an ability" or "Nobody spends anything on it" marked.
