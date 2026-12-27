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

At reveal, `Shown` stores one `SpotReading` for the table, the result and the card. The coach's latest marks carry over even when she repeats the words. The comparison still uses the last round that introduced its own words.

Kit paths below are relative to `apps/ios/Packages/DuckKit/Sources/DuckKit`. Screen paths are relative to `apps/ios/App/Screens`.

| File and function | Rule | Shared case |
| --- | --- | --- |
| Contract.swift, SceneRecord and Constants | Decode entryAt and spotLevel from the record, abilityReach and openWindow from constants. Add the marked goals to the sealed round and Shown. | crossing, ability, finish |
| Geometry.swift, Array of Point.distanceToSpot and Draft.arrival | Use the segment algorithm above at g = 0. Use point(at:) for ability placement and replay. A different endLevel cannot arrive or clear. | crossing |
| Usable.swift, Constants.fault(in:roundEndsAt:) | Replace the short check with `path.metres < minPath - 1e-9`. Keep hold handling first. | moves |
| Room.swift, check(_:start:) and lock | Keep the existing check over every adjacent pair. A wall refusal leaves the answer count at zero. | wall |
| Draw.swift, Draw.useAt and draft | Initialize useAt to 1.0. A walk uses the chosen destination by default, matching the marker and slider. Keep staying at 0. The untouched Drone stamp on The corner must clear by entry. | ability |
| Stroke.swift, move(to:) and Draw.swift, status | Keep path.count < most, including the starting dot. At the cap show "Point limit reached. Start a shorter line." For [input count, collected count, raw fault], alternate (6,6) and (7,6). Submit the raw path separately. The loops are scribbles through 600 and an oversized draft is empty. | points |
| Room.swift, send and Start.swift and ChangeWords.swift, body | Trim first. Use `sentence.utf16.count <= 200`. Rows are [text, UTF-16 units, accepted]. Pass nonempty marked goals to send and keep them for the rewrite. | sentences |
| Room.swift, reveal and view | Use `shown.last(where: { $0.kind != .sameWords })` before appending. Compare normalized words with that round. For the revealed view search shown.dropLast() the same way. For writing search all shown. Zero in before means nil, otherwise use round-N. | series |
| Reveal.swift, Reveal.body | Show whether any marked goal is met after reveal. Say "The words left this open" when none is met. Say "All five are you" when one person fills all five. | ability, finish |
| Room.swift, finish and LastPages.swift, WriteLastLine.body | Apply the decision below before making the card. Check both values of leftOpen after the one stay. | finish |
| Room.swift, next and Reveal.swift, body | After six reveals refuse next without mutation. Replace any further rewrite action with "Write the last line". | rounds |
| TableWords.swift, seconds | Round the shortest decimal representation half up to hundredths. Use a decimal point and strip trailing fractional zeros, then append " s". 1.005 becomes 1.01 s. | seconds, secondsWalk |
| Restore a saved game | Does not apply to iPhone or iPad. The app keeps drafts and rounds in memory and forgets them when it closes, as About says. | restore.pads, restore.rooms, restore.android |

For the finish decision, an ability reaches if the point at its distance share is inside or within abilityReach of the spot. Its second is leaveAt + share*length/runSpeed. One clear requires exactly one reaching use by entry. Ignore requires an answer and no reaching use at any time. Go around also requires no arrival at any time. A stay is an answer. If any marked goal is met, clear leftOpen and require all four fields. Otherwise refuse with field leftOpen unless the coach explicitly ticks it. With the tick, accept an open card. Never fill an absent seat.
