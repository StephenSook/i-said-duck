# The Android live room pages and a screen reader

Junie ran this from the command line. Claude Code wrote the request.

## What we asked for

Walk the pages of a live room the way a screen reader gets them, for the coach and for a player. Fix each real fault, and never make one up. Before the reveal, no spoken word may give away where another player goes.

## What Junie found

Two faults:

- The page where the coach writes had no heading.
- After a player locks, the map said "Your own arrow" and not where the opponent sets up.

## What Junie changed

- A new test in `apps/android/app/src/test/kotlin/com/stephensookra/isaidduck/NamedTest.kt` opens seven pages with made-up messages and counts them. The place where another player goes must not be spoken before the reveal, and must be spoken in the reveal.
- `OnlineCoachPages.kt` got a title, and `LivePages.kt` says where the opponent sets up.

## What Junie ran

- It took the name off the Join button. The test failed with "Player join page: control 217 has no spoken words". Then it put the name back.
- The Android tests and lint: exit 0.

## After Junie

Junie's title, "Write the words", was a new line on the screen with words that the website does not have, and its report did not say so. Claude Code took it out and made the note about the habit the heading, so nothing new is on the screen. The room with no internet and the iPhone app had the same gaps, and they are fixed too. The Android tests and lint passed again. The iPhone app was built and not opened.

## Not checked

Nobody has listened with TalkBack or VoiceOver on a real phone.

No person has reviewed this.

Commits: 6e7b1a8cec59
