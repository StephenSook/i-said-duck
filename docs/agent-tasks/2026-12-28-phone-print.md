# Print the last-line card

I worked outside Air because Stephen assigned this repo copy to Codex.

## Request and changes

Add Print beside Share after "Make the card" on supported devices.

- iPhone and iPad use UIPrintInteractionController with an iPad button anchor. Android uses PrintManager and a PrintDocumentAdapter that writes a PdfDocument.
- Both print the last reveal without changing it. The page adds the coach's sentence and numbered map to the website's plan, seat notes, dated counts and practice warning. Practice saves no lock time, so it gives the order only.
- Rings mean stay. Empty seats say "No answer". Open jobs and close calls stay clear. Samples use madeUp: true. No new permissions or dependencies.

## Checks

Tests first. Swift failed on the old code because drawCard and the final reveal were missing. All 126 DuckKit tests now pass.

- Swift tests read back one-page Letter and A4 PDFs, checking text, map numbers and character bounds. They cover four 140-character fields and a 200-character sentence. I inspected both normal and long page images. iOS passed simulator SDK type checking.
- pnpm check passed art, then hit a blocked tsx socket. Separately, types, lint, build, facts, words, look, scenes, leaks and size passed using node --import tsx for scripts. Vitest passed 1,046 tests and skipped one.

## Not checked

- Gradle's lock and socket were blocked before Android compilation or tests, both before and after implementation.
- Local ports blocked server tests and the website print test. Approval requests failed.
- No device, app launch, printer, dialog, cancellation, iPad anchor, visibility, keyboard, reduced motion or layout checks at 320, 390, 768 or 1366.
