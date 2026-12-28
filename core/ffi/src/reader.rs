use crate::{DuckError, read, write};
use protocol::{ClientMsg, Draft, Seat};

/// Who reaches the spot, when, and how long it stays open. In and out as JSON, the same as on the web.
#[uniffi::export]
pub fn read_arrows(json: &str) -> String {
    geometry::read_arrows(json)
}

/// `ok`, `empty`, `too-short`, `scribble` or `too-far`.
#[uniffi::export]
pub fn check_draft(draft_json: &str, limits_json: &str) -> String {
    geometry::check_draft(draft_json, limits_json)
}

/// How far a player could get if they left at this second, as a JSON list of points.
#[uniffi::export]
pub fn reach_ring(start_json: &str, leave_at: f64, limits_json: &str) -> String {
    geometry::reach_ring(start_json, leave_at, limits_json)
}

/// Reads a message of the room server as strictly as the website does, and gives it back as JSON.
#[uniffi::export]
pub fn parse_server_msg(json: &str) -> Result<String, DuckError> {
    protocol::parse_server_msg(json).map(|msg| write(&msg)).map_err(|why| DuckError::Unreadable { why })
}

/// A message for the room server, checked and written by the core.
#[uniffi::export]
pub fn encode_client_msg(json: &str) -> Result<String, DuckError> {
    read::<ClientMsg>(json).map(|msg| protocol::encode_client_msg(&msg))
}

/// Reads one message of a room with no server, without its signature. For tests: a room reads its own messages.
#[uniffi::export]
pub fn parse_nearby_msg(json: &str) -> Result<String, DuckError> {
    protocol::parse_nearby_msg(json).map(|msg| write(&msg)).map_err(|why| DuckError::Unreadable { why })
}

/// The bytes of a player's fingerprint before SHA-256. For tests against contracts/fixtures/commit.json: a room makes its own.
#[uniffi::export]
#[allow(clippy::too_many_arguments)] // the plan fixes this list
pub fn commit_bytes(room: &str, round: &str, wording: &str, seat: i32, key: &str, draft_json: &str, secret: &str) -> Result<Vec<u8>, DuckError> {
    let seat = u8::try_from(seat).ok().and_then(|n| Seat::try_from(n).ok()).ok_or_else(|| DuckError::Unreadable { why: "a seat is from 1 to 5".into() })?;
    Ok(protocol::commit_bytes(room, round, wording, seat, key, &read::<Draft>(draft_json)?, secret))
}
