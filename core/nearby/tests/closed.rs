//! Every rule, every cheat and every saved failure once more, on phones whose app is closed and opened again after each step.
//! `common::step` does the closing. Nothing else is different, so coming back may not change one single answer.
#![allow(clippy::duplicate_mod)]
#[path = "cheats.rs"]
mod cheats;
#[path = "replay.rs"]
mod replay;
#[path = "rules.rs"]
mod rules;
