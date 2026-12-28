# The Rust core on iPhone and Android

One Rust crate, and UniFFI 0.33.0 writes the Swift and the Kotlin from it. It covers the reader, the messages, a room on our server, and the room with no server, for the coach's device and for the players' phones.

**How to use it:** read one of these two files. Each is short, and the tests play whole rounds with it.
- Swift: [Example.swift](swift/Tests/DuckCoreTests/Example.swift)
- Kotlin: [Example.kt](kotlin/src/test/kotlin/com/stephensookra/isaidduck/core/Example.kt)

In both, every step gives a new state. Show what it says, and send everything in `send`, in order. The app also gives the core one place to store a text, so a player's phone can come back after the app was closed.

## iPhone: what to run on the Mac

Needs a Mac with an Apple chip, Xcode 27.2 and rustup.

```
bash core/ffi/build-iphone.sh
```

It builds the core for iPhone, the simulator and the Mac, puts it in `core/ffi/swift/DuckCoreFFI.xcframework`, and runs the Swift tests. Run it again after each change in `core/`. The folder it makes is not in git. CI runs the same script before it builds the app.

Then, in `apps/ios/project.yml`:

```yaml
packages:
  DuckCore:
    path: ../../core/ffi/swift
targets:
  ISaidDuck:
    dependencies:
      - package: DuckCore
```

and `cd apps/ios && xcodegen`. In Swift: `import DuckCore`.

## Android: what to add

Nothing to build. The files are in git. In `apps/android/settings.gradle.kts`:

```kotlin
include(":core")
project(":core").projectDir = rootDir.resolve("../../core/ffi/kotlin")
```

In `apps/android/app/build.gradle.kts`:

```kotlin
android {
    sourceSets.named("main") { jniLibs.directories += project(":core").file("jniLibs").path }
    buildTypes { release { proguardFile(project(":core").file("duck-core.pro")) } }
}
dependencies {
    implementation(project(":core"))
    implementation("net.java.dev.jna:jna:5.19.1@aar")
}
```

Without `duck-core.pro` the release build starts and then stops at the first call.

## What an app must do

- **Use `newCoachRoom`, `joinRoom` and `comeBack`.** They bring the phone's own hashing, signing and random bytes. Do not write other tools: the room's key would then be in the app's hands. The core asks for each signature itself, and there is no function to ask for one.
- **Give each new connection a new line number** on the coach's device, and say `lost` when one ends. The bridge then knows which phone gets what.
- **Say `connected` each time the line comes up,** also after a drop.
- **Say `tick` once a second** while a round is open. The bridge has its own clock.
- **Ask the player before `sameDigits` and `openAnyway`.**
- **After `ToolsFailed`, start a new room.** Nothing was sent, and this room stays closed.
- **Give a verdict only when the round stored in the app matches the signed round exactly.** See below.
- Use one thread for a room.

## Coming back after the app was closed

A player's phone comes back to its room with its drawing, its lock and its key. `RoomFile` in the two examples is all the app needs.

- **The app writes a `RoomStore`:** `save` puts one text in the place of the last one, and `clear` takes it away. The core calls both. `save` may come back only when the text is safely stored.
- **The order is not up to the app.** The core stores the new state first, and only then gives the app anything to send. If `save` fails, the step gives `NotSaved` and nothing to send, and that room object stops. Open the room again with `comeBack`. What was not stored never left the phone.
- **Keep the invite too.** When the app opens, or a code is scanned, and a text is stored: call `comeBack` with the invite and that text. Then say `connected` when the line is up. Use one room object at a time.
- **Call `draw` each time the player lifts the finger.** Then a drawing that is not locked is there again too, in `drawingJson`.
- **`comeBack` refuses** a text that is damaged, or from another room or seat, or whose key is gone. It throws nothing away, so the app can tell the player first.
- **`joinRoom` refuses with `AlreadyJoined`** when this phone has a key for that seat already. Nothing changes, so the saved room can still come back.
- **Call `end` when the room is over or the player leaves.** It clears the store first and then forgets the key. After that no old copy can come back. If it fails, call it again.
- **If the app was closed halfway through `end`,** or the key is gone and the text is still there, call `forgetRoom` with the invite and then `joinRoom`. `Player` in the examples does this at each start. Never do it for a room that can come back.
- **A phone that starts again has a new key.** The coach's device keeps the first key of each seat, so it refuses the new one. The phone never gets a round there, and signs no second lock and no second list. That player needs a new room. Only a phone whose first join never arrived can still play.
- **The private key is never in the text.** It is in Android's key store or the iPhone's keychain. The text does hold the arrow and the secret of its lock, so keep it where only this app can read it, and out of every backup. On Android that is `noBackupFilesDir`.
- **What this cannot stop:** a player who puts back an old text on purpose. That phone can sign a second lock. An honest coach's device keeps the first. The plan's section 20 says what happens when the coach's device helps.
- **A power cut.** `RoomFile` syncs the new text, renames it, and then syncs the folder, so the save is with the phone's storage before anything is sent. On iPhone it uses `F_FULLFSYNC`, which also asks the drive to empty its own memory. **Android cannot promise that last part.** Some phones, such as the Pixel 4a, are set up to skip it (`fsync_mode=nobarrier`), and no app can change that. A battery that dies at once can then bring back an older text. That phone is like one with an old copy: it can sign a second lock, and an honest coach's device keeps the first. An app that is closed or crashes loses nothing. Neither system says when a new key in its key store is safe from a power cut. If the key is lost, the phone starts again as above.
- **The 30 seconds start again** when the app opens again, so a wait can be longer and never shorter.

## When a phone may give a verdict

A verdict needs the second the entry comes (`deadline` in `readArrows`), and no message between phones carries it. The app has it only for rounds in its own files. So:

- **A phone gives a verdict only when the round stored in the app matches the signed round exactly.** The signed round is `roundJson`. The same name is not enough: `scene`, `roundEndsAt` and `notes` must all be equal. The sentence, the seal and the time are made in the room, so no stored round has them.
- **Otherwise it shows the arrows and the leave times, with no verdict.**

## What the core does not offer yet

- **The coach's device coming back after its app was closed.** Its key and the room live in memory only. If that app is closed, start a new room.

## Files

| Folder | What | Edited by hand |
|---|---|---|
| `src/`, `tests/` | the bridge in Rust | yes |
| `kotlin/src/main`, `swift/Sources/DuckCore/*.swift` | the phone's own tools, and the ways in and out | yes |
| `kotlin/src/generated`, `swift/Sources/DuckCore/Generated`, `swift/Include`, `kotlin/jniLibs` | written by `build.sh` | never |
| `cases/` | signatures made on a Mac and on Java. Each side checks both | never |

`bash core/ffi/build.sh` writes the generated files, on 64-bit Linux. CI runs it with `--check` and fails if one byte differs. New signature samples: run either test with `DUCK_SIGNATURES_TO` set to a folder.
