# The Rust core on iPhone and Android

One Rust crate, and UniFFI 0.33.0 writes the Swift and the Kotlin from it. It covers the reader, the messages, a room on our server, and the room with no server, for the coach's device and for the players' phones.

**How to use it:** read one of these two files. Each is short, and the tests play whole rounds with it.
- Swift: [Example.swift](swift/Tests/DuckCoreTests/Example.swift)
- Kotlin: [Example.kt](kotlin/src/test/kotlin/com/stephensookra/isaidduck/core/Example.kt)

In both, every step gives a new state. Show what it says, and send everything in `send`, in order. That is all an app does.

## iPhone: what to run on the Mac

Needs a Mac with an Apple chip, Xcode 27.2 and rustup.

```
bash core/ffi/build-iphone.sh
```

It builds the core for iPhone, the simulator and the Mac, puts it in `core/ffi/swift/DuckCoreFFI.xcframework`, and runs the Swift tests. Run it again after each change in `core/`. The folder it makes is not in git, so CI needs the same step before it builds the app.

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

- **Use `newCoachRoom` and `joinRoom`.** They bring the phone's own hashing, signing and random bytes. Do not write other tools: the room's key would then be in the app's hands. The core asks for each signature itself, and there is no function to ask for one.
- **Give each new connection a new line number** on the coach's device, and say `lost` when one ends. The bridge then knows which phone gets what.
- **Say `connected` each time the line comes up,** also after a drop.
- **Say `tick` once a second** while a round is open. The bridge has its own clock.
- **Ask the player before `sameDigits` and `openAnyway`.**
- **After `ToolsFailed`, start a new room.** Nothing was sent, and this room stays closed.
- Use one thread for a room.

## What the core does not offer yet

- **Coming back after the app was closed.** The key and the locked arrow live in memory only. If the system ends the app in the middle of a room, that phone cannot come back to it. A drop of the line is fine.
- **The second the entry comes, on a player's phone.** `readArrows` needs `deadline`, and no message between phones carries it. The app has it only for rounds in its own files.

## Files

| Folder | What | Edited by hand |
|---|---|---|
| `src/`, `tests/` | the bridge in Rust | yes |
| `kotlin/src/main`, `swift/Sources/DuckCore/*.swift` | the phone's own tools, and the two ways in | yes |
| `kotlin/src/generated`, `swift/Sources/DuckCore/Generated`, `swift/Include`, `kotlin/jniLibs` | written by `build.sh` | never |
| `cases/` | signatures made on a Mac and on Java. Each side checks both | never |

`bash core/ffi/build.sh` writes the generated files, on 64-bit Linux. CI runs it with `--check` and fails if one byte differs. New signature samples: run either test with `DUCK_SIGNATURES_TO` set to a folder.
