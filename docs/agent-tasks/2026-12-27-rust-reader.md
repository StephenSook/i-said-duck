# The arrow reader in Rust

Tool: Claude Code, outside Air. Air and RustRover are not installed on this computer yet. Built in Ubuntu on this Windows computer.

Asked: Task 11. `read_arrows`, `check_draft` and `reach_ring` in Rust, with the shapes TypeScript has. Read every number from `contracts/constants.json`. Agree with TypeScript on the 30 old drawings and on 10,000 random arrows from a fixed seed. Build it for the web with one pinned wasm-bindgen, and let CI fail when the output differs. Do not switch the site to it.

Raw result: `core/geometry` is the reader. `core/wasm` is the web build, and `core/wasm/pkg` holds its files. `pnpm core:agree` compares both readers on the 10,000 arrows, with the seed in the constants file. It found no difference. The 30 old drawings gave no difference either. They had been opened before, so that compares two programs and is no check against people.

Found: on three more seeds, 30,000 more arrows in all, the first version differed in 3 rounds. In one of them the TypeScript was wrong, and in two it was the Rust. The cause: whether an ability is within reach of the spot is asked with no room for rounding, so an ability used exactly on the line can go either way. The Rust now leaves a billionth of a metre there, as both readers already do elsewhere. After that 9 rounds differed on those three seeds. A third program, in Python with 60-digit numbers, worked out all 9. The TypeScript was wrong in all 9 and the Rust was right. `reader/ts/read.ts` is Stephen's file, so it is not changed here.

Added to the shared numbers: `samePlan.wayIn` and `ringPoints`. The first was a 10 written inside `read.ts`, which still has its own copy. The second is new, because TypeScript draws the ring as a circle and has no list of points.

Checked: ten faults planted in copies of the code, each caught, then removed: another random sequence, no shakes at all, a smaller shake, another way in, a late ability at the exact second, the level ignored, a looser scribble, the ring upside down, no smaller spot, and no room for rounding. The files for the web came out the same, byte for byte, from two folders with two package stores.

Failed on the way: a test of ours stopped the first push, because the Rust test had copied a running speed. It reads the shared file now. Also, the 10,000 arrows missed the planted random sequence. With the shakes turned off they still all agreed, because the check with a spot 1 metre bigger or smaller speaks first. Three paths that double back were added, where the shakes alone decide, and they catch it.

Not done: the iPhone and Android builds, the bridges for Swift and Kotlin, the command-line build, the run on match data, and any use of Rust on the site.

A person changed or refused: nothing yet. No person has reviewed the code.

Commits: dfc4bfe, eec8f9a, b172d98, 2ef79aa, be59948
