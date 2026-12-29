# What Qodana found in the Android app

Junie did this from the command line with its free model, Junie Lite. It used 77 calls and cost nothing. JetBrains Qodana found the notes first.

## What we asked, word for word

> JetBrains Qodana read the Android app in apps/android. We use Kotlin 2.5.0, where position-based destructuring with square brackets is stable: `[val a, val b] = pair`, `for ([a, b] in list)` and `{ [a, b] -> ... }`. The old form with round brackets still compiles, but it says nothing about whether the order or the name counts. Qodana marks it.
>
> Clean up our own Kotlin in apps/android/app/src/main, apps/android/nearby/src/main and apps/android/room/src/main:
>
> 1. DestructingShortFormNameMismatch and CustomComponentDestructuringMigration: 37 places in Game.kt, MapPicture.kt, PrintCard.kt, screens/Draw.kt, screens/LivePages.kt, screens/Recorded.kt, screens/TableScreen.kt, nearby/PlayerRoom.kt, room/Content.kt, room/Drawing.kt, room/Geometry.kt, room/Labels.kt, room/Room.kt, room/SpotReading.kt, room/Words.kt, room/live/Invite.kt and room/live/Messages.kt. Find every destructuring there and use square brackets. In two files (screens/LivePages.kt and screens/Recorded.kt) Qodana says that the names do not match the property names. Read those two carefully and say whether a value lands in the wrong name. If it does, that is a real fault: write a test first.
> 2. HasPlatformType: write the type in room/Words.kt (a Regex or a String that comes from Java) and in our build.gradle.kts files.
> 3. ConvertLongToDuration in Look.kt: use the Duration form of delay.
> 4. ConvertArgumentToSet in screens/TableScreen.kt, only if the order of the result stays the same.
> 5. CanConvertToMultiDollarString in core/SystemTools.kt, only if the string stays the same, character for character.
>
> Leave these alone: core/ (another person owns it, and part of it is made by a machine), AndroidManifest.xml files, settings.gradle.kts, and the lines that Qodana calls unstable in app/build.gradle.kts. Change no behaviour, no text that a person reads, no number and no test that is there now. Add no comment that only silences the tool.
>
> Check it from apps/android with these settings, one Gradle command at a time:
> export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=$HOME/Library/Android/sdk DUCK_CORE_LIB=$HOME/dev/_scratch/duck-core-target/debug
> ./gradlew -q --offline --max-workers=3 :room:test :nearby:test
> ./gradlew -q --offline --max-workers=3 :app:testDebugUnitTest
> Do not start an emulator and do not use adb.
>
> In this task leave docs/JETBRAINS-LOG.md alone. The person who reviews your work writes that line.
>
>
> Rules:
> - Work only in this folder. Read AGENTS.md first. Never touch server, contracts, core, spec, web/src/net or reader.
> - Test first. See the test fail for the right reason, then fix the cause, not the test. Never raise a limit or loosen a check.
> - Keep it small. Reuse the classes and helpers that are there. No new dependency. Plain English a ten-year-old can read. No em dashes, en dashes or curly quotes.
> - Do not commit. Do not start more than one browser worker.
> - Never say that something passed if you did not see it pass. End with: what was wrong, what you changed, which commands you ran and what they printed, and what you did not check.

## What Junie found

In two files the names did not match the names of the parts. No value landed in the wrong name, so there was no fault to fix. Junie moved our Kotlin to square brackets, which say that the order counts. It wrote down the types that were left out, and used a set where the order did not matter. No text or number that a person sees changed.

## After the agent

Claude Code read every line and ran every Android check again: 721 cases, none failed. No code was changed after that.

One place needed a test. An invite link holds the room and the secret seat code side by side, and Kotlin takes them by order. A new test checks that the seat code never lands in the address of the room. With the two names swapped, it fails.

One serious Qodana note in our Kotlin now stops a pull request.

**Not checked:** Qodana also marks code in core and in settings files. We left those alone.

Commits: 0a09e2be5758, 780425cd8ae2, 536ec4433328
