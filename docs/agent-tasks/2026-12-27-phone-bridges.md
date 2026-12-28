# The Rust core on iPhone and Android

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. The Rust, the Android build and the Kotlin tests ran in Ubuntu on this Windows computer. The Swift ran on the Mac that CI uses.

Asked: bridges in `core/ffi` with UniFFI 0.33.0, for the reader, the messages, server rooms and the no-server room. The core alone decides what is signed and when. Do not change the apps.

**What it is.** One Rust crate, the Swift and Kotlin written from it, and a small file in each language with the phone's own hashing, signing and random bytes. The bridge makes a new key for each room and a new secret for each lock. It has no function that signs, and none that shows a key or a secret. If a system tool fails, nothing is sent and the room stays closed. How to use it is in `core/ffi/README.md`.

**The job left by 2026-12-27-unsigned-join.md**
- The answer to a `join` goes only to the line it came on.
- Once a seat has signed something, messages for everyone reach only the lines where that seat signed. A new line that only sent a `join` waits, and gets what it missed when the seat signs on it.
- A new line never pushes an old one out, even when the seat signed on it. Signed messages can be copied too.
- For this, `core/nearby` now says which seat a message was for, and whether that seat signed it. No rule in it changed.

**Checked**
- Rust: 12 tests of the bridge. Kotlin: 12 tests on the real core. Swift: 11 on the Mac in CI. Both languages read every example message, give `commit.json` byte for byte, and play whole rounds.
- Java's signatures pass on the Mac, and the Mac's pass in Java. Some have a number that starts with a zero byte, where the packing is easy to get wrong.
- 17 planted faults were caught: 13 in Rust, 3 in Kotlin, 1 in a generated file. Two of the Rust ones got through at first, so two tests are stronger now.
- The build gave the same bytes from two folders here, and again in CI.
- A throwaway Android app, built for release with its code shrunk, played one whole round in the Android 16 emulator. It is not in the repo.

**Found on the way.** The first test for "no arrow leaves early" looked for 701, which also turns up inside a hash. It looks for .701 now.

**The core does not offer this yet**
1. A phone whose app was closed cannot come back to its room. The key and the locked arrow are in memory only.
2. A player's phone does not get the second the entry comes, so it can read the arrows only for rounds in its own files.

Not done: neither app uses the bridge yet. Nothing has run on a real phone. No person has reviewed the code.

Commits: 78dc7e902ff6, 915296118bc0, 5c49073d3568, 9ea00d3cbc73, 9f020cbb6bc9, fff9f5034cba, 207bdeab9584, b1405fb63494, 20d736751d8e, 0cbd26c79f82
