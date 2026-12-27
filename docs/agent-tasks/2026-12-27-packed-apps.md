# The leak scan opens app files

Tool: Junie.

**Asked:** we soon publish an Android app and an iPhone app. Both are zip files, and the scan could only say it cannot open them. Open .apk, .ipa, .aab and .zip in memory with no new dependency, scan every member and every member name, and fail when something cannot be read. Tests first. No commit.

**Changed**
- `scripts/leak_scan.ts` opens those four kinds, and zips inside them up to two deep. A fault names the packed file and the member. Other packed kinds keep the old rule, also inside a zip.
- A member with a zero byte counts as binary. Its strings of 6 characters or more are read as UTF-8 and UTF-16LE. Length bytes in .dex and resources.arsc, and marker bytes in compiled plists, would hide a name, so these are handled.
- New rule, `secret key`: private key blocks, and AWS, Google, GitHub and "sk-" keys. The scan had no rule for keys. It runs on every file the scan reads. gitleaks is still a separate check.
- A member also fails on a live room round, a wrong checksum, or two different names for itself. zip64 files fail as unreadable.
- A printed place now also hides a key, and a two-part name written with `_` or `/`.
- New tests in `scripts/leak_scan_packed.test.ts`, with small zips made in the test. Everything planted is made up.

**Checks**
- The first 18 tests failed before the code was written. One expected count in them was wrong (6, should be 5) and was fixed.
- A stress run found a bug: a very long string in a binary member (about 8 million characters) gave a false "cannot be read". A 19th test failed on it, then passed.
- `pnpm exec vitest run scripts/`: 227 passed, 1 skipped.
- `pnpm check`: **failed**, exit 1. Lint reports errors in `web/backup`, an old build folder that is not in git and was there before this task. It was not touched.
- Each part of `pnpm check` run alone: art, facts, look, scenes, server, site (build, leak scan, size), types and words passed. `eslint` with `web/backup` left out passed.
- All tests (`pnpm check:test`): one run had 3 timeouts at 5 seconds, in two word check tests and one `/how` page test. The next three runs each passed 964 with 1 skipped. The computer was busy (load about 20).
- Zips made in memory by `zip` (133 members) and `ditto` (43 members), and the Gradle jar (35 members), were read in full.
- A 149 MB Mach-O file and a 200 MB member of zero bytes each took about 12 seconds.

**Not checked**
- No real .apk, .ipa or .aab. None is in this folder.
- False alarms are likely on a real app. Mach-O files of other projects, from `node_modules`, gave "seven-digit id" and "exact time", and one gave "secret key" for a key header the library holds as text. A two-letter test name also matched in random bytes. There is no allow list for binary members.
- Not read: zip comments, the APK signing block and other bytes the zip directory does not list, strings under 6 characters in binary members, UTF-16BE outside compiled plists, and text that is compressed inside a member, such as in a picture.
- The command still takes folders, not a single app file.
- No line in `docs/JETBRAINS-LOG.md`, because the task allowed three files only.

## After the agent

I ran the scan on a real release build of the Android app. It read 117 members and gave eight alarms. All eight were false: a thread limit, two compiler build numbers in four library files, two fonts, and one zipped list it could not open.

- Three exact numbers now pass, and only inside `.dex` and `.so` files.
- The list and the fonts pass only while they are byte for byte the files I read. My first version let any font hold any number and opened any `.gz`. A review showed ways around that.

The same build now passes with 118 members read. With the private list of names it still flags one library file, for an ordinary word. That run stays a check by hand.

Not checked: an `.ipa` and an `.aab`.

Commits: 0c00feec90df
