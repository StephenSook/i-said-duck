//! What goes over the line, and the exact bytes that get fingerprinted. The shapes copy contracts/src/types.ts,
//! and the files in contracts/fixtures must read the same here and in TypeScript.
mod bytes;
mod messages;

pub use bytes::{code_bytes, commit_bytes, key_bytes, list_bytes, lock_bytes, message_bytes, seal_bytes};
pub use messages::*;
