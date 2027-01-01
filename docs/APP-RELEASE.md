# Phone apps: how a release is made, and the answers for the stores

Both apps are free, with no account, no ads and no tracking. The rounds inside the apps are made up.

## Build

| | iPhone and iPad | Android |
|---|---|---|
| Name | `com.stephensookra.isaidduck` | `com.stephensookra.isaidduck` |
| Lowest system | iOS 26 | Android 8 (`minSdk` 26) |
| Site for live rooms | build setting `DUCK_SITE` | Gradle property `roomSite` |
| Signing | the team in `Config/Local.xcconfig`, not in this repo | a key outside this repo, given with `duckKeystore`, `duckKeystorePassword` and `duckKeyAlias` |

A release build without the site address has no live rooms and says so. A key or a password never goes in this repo.

Round alerts need a live connection and a running app. If iOS pauses or stops the app, no alert can arrive.

SHA-256 of the Android signing certificate, so that anyone can check the file they got:
`1E:9A:26:C4:63:9E:70:B8:E9:33:B9:F0:0D:78:4E:BB:5F:5B:53:8E:E2:0A:93:1B:DC:EA:02:95:BE:E7:00:FD`

Check it with `apksigner verify --print-certs FILE.apk`.

## Encryption: the answer is "no" on the App Store form

Decided on December 28, 2026. `ITSAppUsesNonExemptEncryption` is `false`.

- The app signs a sealed arrow and checks the signature. It uses CryptoKit from Apple for that (`SHA256`, `P256.Signing`). It also uses HTTPS and Bluetooth from the system.
- The Rust core inside the app has 54 packages, ours included. None of them does cryptography. `p256`, `sha2`, `hmac` and `ecdsa` are only there for the tests. See for yourself, in `core`: `cargo tree --locked -e normal -p duck-ffi --target aarch64-apple-ios`. With `-e normal,dev --workspace` the four appear.
- Apple's table says that an app limited to the encryption inside its operating system needs no documents. So no country has to be left out.
- If a cryptography package ever goes into the core, this answer has to be read again.

## Privacy answers

- The microphone turns words into text on the phone. The app keeps no sound.
- The camera reads a seat code. On supported iPhones and iPads it can also show arrows on the printed Pondside card. Camera pictures stay on the device. The app does not save them.
- Our server clears the live room's words, arrows and reasons 24 hours after the room opens. If the coach taps "Save for someone new", a copy of the revealed rounds and card stays until deleted. Tap "Delete this session" and confirm.
- In a room with no internet, the words, arrows and reasons stay on the devices.
- `PrivacyInfo.xcprivacy` names two system calls: the time since start (`35F9.1`) and the date of a file in our own folder (`C617.1`, called by Rust's standard library). Tracking is off.

## Before a release goes out

1. Every test in `.github/workflows` passes for the commit.
2. The exact release build starts on a real iPhone and a real Android phone, and one round is played.
3. The version line at the end of About shows the number of this build.
4. The words in the store match what the app does today. Bluetooth between real phones and a real television are only named as tried after somebody tried them.
