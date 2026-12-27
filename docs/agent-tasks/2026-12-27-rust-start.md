# The first part of the Rust core

Tool: Claude Code, outside Air. Started from a terminal, because Air and RustRover are not installed on this computer yet. Built in Ubuntu on this Windows computer.

Asked: the messages, the room states and `commit_bytes` in Rust. The example files must pass in Rust and TypeScript, and the seal must be the same bytes in both. Say exactly how a number becomes bytes, because three platforms depend on it.

Raw result: `core/protocol` reads every message from the room as strictly as TypeScript does, and holds `seal_bytes` and `commit_bytes`. `core/room-client` keeps the room states and follows `web/src/local/link.ts`. The rules for the bytes stand beside `commit_bytes`. `contracts/fixtures/seal.json` and `contracts/fixtures/commit.json` hold worked examples. A third program in Python wrote them from the written rules, so neither Rust nor TypeScript marked its own work.

Found: Rust's usual way to read a number can be off in the last digit, and then a fingerprint would not match. Exact reading is turned on, and one example fails without it.

Checked: seven faults planted in Rust and two on the TypeScript side were each caught, then removed. They were lengths the wrong way round, no lengths, a minus zero, inexact numbers, extra fields, later rounds before the reveal, coming back with the code and not the key, a wrong TypeScript length, and a CI list that forgot the Rust job.

Failed on the way: a test keeps its own list of jobs, and it did not know the Rust job. It is added there.

Found in review: Greptile saw that Rust took an empty ability name, which TypeScript refuses. Four examples were added and failed first, then it was fixed.

Not done: the messages of a nearby room, `read_arrows`, `check_draft`, `reach_ring`, `Nearby.tla` and the phone bridges. The sealed drawings were not opened. Nothing was built for a phone or the web yet.

A person changed or refused: Pravin asked for a fixed first part, `duck-commit-1`, a full example for the phones, a test that no broken number gets through, and a written rule for the secret. All four are in. The secret rule is only written down, and `core/nearby` must enforce it when it is built. No person has reviewed the code yet.

Commits: 58980c0, 6dcd173, 07c85b4, a58bdb0, 136a207, 7073e49
