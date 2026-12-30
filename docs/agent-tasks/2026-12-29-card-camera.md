# The table on paper

I worked outside Air because Stephen assigned this repo copy to Codex.

Asked to stand the same ribbons on the printed map and keep the full table without a camera.

## What was already printed

- `print/map-card.pdf` (US Letter) and `print/map-card-a4.pdf` (A4) print Pondside in landscape. Both use `madeUp: true`.
- `print/card.json` gives a 250 x 184 mm picture. The 190 x 130 mm map starts 30 mm from the left and 27 mm from the top. One map metre takes 2.5 mm.
- `scripts/map_card.ts` draws the walls and names from `content/made-up/map.svg`. The paper shapes around them already use seed 20261229. Instructions and a 100 mm ruler sit below the picture.
- The web result card prints words, dated counts and seat lines where available. It has no fixed map size. The phone result sheets can include an arrow sketch at 300 or 240 points wide before fitting the page. Neither is the tracking target.

## What changed

Only a matching made-up round on a supported device gets the button. DuckKit renders the Letter PDF at 1500 x 1104 pixels. ARKit checks that crop at 0.25 m wide. RealityKit draws the paths. Time rises 6 mm per second, scaled down together on long rounds to keep the top within 200 mm.

Both views share the slider, seat choice and words. The app passes only the card pose and frame time to the drawing code. It saves and sends no camera pictures. Updated the prompt, About and release notes.

Left `web/src/routes/Privacy.tsx:47` unchanged. Its exact text is "Offline rooms use Bluetooth and camera. The microphone types words, never saves sound. On every phone, the room file and its key stay until you leave that room."

## Checks in this copy

- Tests first. Three script checks failed on missing resources, button and copy. The Swift tests first failed to compile without PrintedMap and CardSight. Temporary faults in the round check, axes, crop and delay made all five Swift tests fail at their assertions. Restored the source.
- `swift test --package-path apps/ios/Packages/DuckKit --disable-sandbox` passed 247 tests with a local compiler cache.
- XcodeGen passed. Swift 6 strict type checks passed with warnings as errors for DuckKit, the app and the new tests against the iPhone simulator SDK.
- Node 24 `pnpm check` stopped at the sandbox's tsx pipe restriction. The facts check passed directly. `pnpm test` passed 1952 Vitest tests with one skipped and 25 Node checks. All six existing print tests passed.
- Sandbox restrictions blocked Xcode package resolution and CoreSimulator. Approval requests failed. No full build or Apple validation result. The preview comparison passed but cannot tell if ARKit accepts the picture. The app stops before tracking if validation fails.

## Still to check on a real phone

1. Build the app and run `ISaidDuckUITests/PrintedMapTests/testPrintedMapPassesImageValidation`. Require a pass.
2. Print each PDF at 100% on flat matt paper. Measure the ruler and picture width.
3. Try Pondside, another made-up map and a test round with the made-up flag off. Check the button only appears for Pondside. Check an unsupported device keeps the full table.
4. Deny camera access. Check one line and Back to table. Reopen without another prompt. Allow access in Settings.
5. In room light, move around the sheet and turn it. Check corners, upright numbers, waiting posts, empty seats and the striped and solid danger column against the normal table.
6. Move the slider. Tap a path, number and seat row. Check the yellow dots and selection persist on return.
7. Cover the picture briefly, then for over a second. Check the hold, "Point at the printed card." and recovery.
8. Check VoiceOver reads Back first and the same table details. Try the largest type, Reduce Motion, keyboard and both orientations. Check layouts at 320, 390, 768 and 1366 points on phones and tablets.
9. Check the camera indicator stops on Back, lock and background. Resume and scan again. Check storage and network activity for pictures.

## After the agent

- We built the app and ran every iPhone test that opens the table on two simulators: 8 passed. The card check was skipped there, because a simulator has no ARKit.
- The privacy page did not say that the camera reads the card. It does now.
- Apple's own check of the card, and the nine steps above, still need a real iPhone and a printed card. So the view is not proven yet.
- A reviewer saw that the solid shapes stayed the same after the coach corrected a reading. They are drawn again now. The test covers what decides them, not the camera picture.

Commits: b9ef5bce139d, 8f1a4c81bf37, 2e58e9a15257
