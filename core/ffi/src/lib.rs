//! The bridge from the Rust core to the iPhone and Android apps. UniFFI writes the Swift and the Kotlin from this crate.
//! Nothing is decided here. The core says what is signed, what is sent and when, and this passes it on.
//! So there is no function that signs, no way to read a key or a secret, and no way to hand one in.
//!
//! What contracts/src/types.ts describes goes in and out as JSON text, because both apps read and write those shapes already.
//! The rest has types of its own.
mod coach;
mod lines;
mod phone;
mod reader;
mod server;
mod tools;

pub use coach::{CoachRoom, CoachState, Outgoing, SeatReason};
pub use phone::{CoachGoals, OwnArrow, PhoneRoom, PhoneState, Warning};
pub use reader::{check_draft, commit_bytes, encode_client_msg, parse_nearby_msg, parse_server_msg, reach_ring, read_arrows};
pub use server::{At, Role, ServerRoom, ServerState};
pub use tools::{DeviceTools, RoomKey, ToolError};

use serde::de::DeserializeOwned;
use std::sync::{Mutex, MutexGuard};

uniffi::setup_scaffolding!("duck_core");

#[derive(Debug, Clone, PartialEq, Eq, uniffi::Error)]
pub enum DuckError {
    /// The scanned code is not one of ours.
    BadInvite,
    /// This text is not what the contract says. It is a fault in the app, not something a player did.
    Unreadable { why: String },
    /// The phone could not hash, sign or give random bytes. Nothing was sent. This room cannot go on, so start a new one.
    ToolsFailed { why: String },
}
impl std::fmt::Display for DuckError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BadInvite => write!(f, "That code is not from a coach's screen."),
            Self::Unreadable { why } => write!(f, "This text cannot be read: {why}"),
            Self::ToolsFailed { why } => write!(f, "This phone could not sign or hash: {why}. Start a new room."),
        }
    }
}
impl std::error::Error for DuckError {}

/// How one seat ended. The words are the contract's `SeatState`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum SeatState {
    Answered,
    NoAnswer,
    LockedNotOpened,
    OpenedLate,
    DidNotMatch,
    Refused,
}
impl From<protocol::SeatState> for SeatState {
    fn from(state: protocol::SeatState) -> Self {
        use protocol::SeatState as S;
        match state {
            S::Answered => Self::Answered,
            S::NoAnswer => Self::NoAnswer,
            S::LockedNotOpened => Self::LockedNotOpened,
            S::OpenedLate => Self::OpenedLate,
            S::DidNotMatch => Self::DidNotMatch,
            S::Refused => Self::Refused,
        }
    }
}

/// An arrow that is the one its player locked, but not a drawing we can use. It is not among the answers.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct RefusedArrow {
    pub seat: i32,
    pub why: String,
}

fn number(seat: protocol::Seat) -> i32 {
    u8::from(seat).into()
}
fn five(seats: Option<[protocol::SeatState; 5]>) -> Option<Vec<SeatState>> {
    seats.map(|five| five.map(Into::into).to_vec())
}
fn refused(arrows: &[nearby::RefusedArrow]) -> Vec<RefusedArrow> {
    arrows.iter().map(|r| RefusedArrow { seat: number(r.seat), why: r.why.into() }).collect()
}
fn read<T: DeserializeOwned>(json: &str) -> Result<T, DuckError> {
    serde_json::from_str(json).map_err(|e| DuckError::Unreadable { why: e.to_string() })
}
fn write(value: &impl serde::Serialize) -> String {
    serde_json::to_string(value).expect("these shapes are always JSON")
}
/// A panic while the room was held leaves it half done, so it stays closed.
fn hold<T>(room: &Mutex<T>) -> Result<MutexGuard<'_, T>, DuckError> {
    room.lock().map_err(|_| DuckError::ToolsFailed { why: "the room stopped halfway".into() })
}
