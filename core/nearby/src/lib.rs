//! A room with no server, as TEAM.PLAN.md section 20 says. `Coach` is the coach's device and `Phone` is one player's.
//! Neither has a line, a clock, a random number or any crypto of its own: they are told what happened, and say what to send.
//! A phone trusts nothing the coach's device says that it can check itself.
//! Not here: keeping a phone's key and drawing when the app is closed. The app must do that, or the phone cannot come back.
mod coach;
mod line;
mod phone;
mod text;

pub use coach::{Coach, CoachEvent, CoachState, To};
pub use phone::{Goals, Own, Phone, PhoneEvent, PhoneState, Warning};
pub use text::{base64url, from_base64url};

use protocol::{Answer, Draft, OpenedArrow, Places, Round, Seat, SeatState, code_bytes, commit_bytes};
use serde::{Deserialize, Serialize};

/// The system's own hashing and signing. The key pair stays inside the system, one new pair for each room.
pub trait Tools {
    fn sha256(&self, bytes: &[u8]) -> [u8; 32];
    /// ECDSA P-256 over SHA-256, with this device's key. 64 raw bytes, r then s.
    fn sign(&self, bytes: &[u8]) -> [u8; 64];
    /// False for a bad signature, and for a key that is not on the curve. `key` is 65 raw bytes, and the first is 4.
    fn verify(&self, key: &[u8; 65], bytes: &[u8], signature: &[u8; 64]) -> bool;
}

/// What the code on the coach's screen carries, one for each seat.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Invite {
    pub room: String,
    pub room_key: String,
    pub seat: Seat,
    pub seat_code: String,
}

/// How many of the five seats must have signed the same list before a phone opens by itself. Two groups of three always share
/// a phone, and a phone signs once, so two lists can never both get there.
pub const ENOUGH: usize = 3;
/// How long a player has before the round can be closed without them.
pub const WAIT_MS: u64 = 30_000;

/// The decisions a phone never leaves to the coach's device. The app always uses `Real`.
/// They sit in one place so a test can take one out and see the cheat it stops work again.
#[doc(hidden)]
pub trait Checks {
    fn key_fits(fits: bool) -> bool {
        fits
    }
    fn may_sign(signed_before: bool, own_place_right: bool) -> bool {
        !signed_before && own_place_right
    }
    fn opens_by_itself(signed: bool, signers: usize) -> bool {
        signed && signers >= ENOUGH
    }
    fn locks_are_real(real: bool) -> bool {
        real
    }
    fn arrow_fits(fits: bool) -> bool {
        fits
    }
}
#[doc(hidden)]
pub struct Real;
impl Checks for Real {}

/// The six digits on every screen. The same coach's key and the same five places give the same digits.
pub fn room_code(room_key: &str, phone_keys: &Places, sha256: impl Fn(&[u8]) -> [u8; 32]) -> String {
    let hash = sha256(&code_bytes(room_key, phone_keys));
    let number = u64::from_be_bytes(hash[..8].try_into().expect("eight bytes"));
    format!("{:06}", number % 1_000_000)
}

/// 32 bytes in base64url. Anyone could guess a shorter secret, and with it the arrow behind a fingerprint.
fn secret_is_long_enough(secret: &str) -> bool {
    from_base64url(secret).is_some_and(|bytes| bytes.len() == 32)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
fn index(seat: Seat) -> usize {
    usize::from(u8::from(seat)) - 1
}
fn seats() -> impl Iterator<Item = Seat> {
    (1..=5).filter_map(|n| Seat::try_from(n).ok())
}

fn fingerprint(tools: &impl Tools, room: &str, round: &Round, seat: Seat, key: &str, draft: &Draft, secret: &str) -> String {
    hex(&tools.sha256(&commit_bytes(room, &round.id, &round.wording, seat, key, draft, secret)))
}

/// An arrow that came, and whether it is the one that was locked.
#[derive(Clone)]
struct Came {
    answer: Answer,
    secret: String,
    late: bool,
    fits: bool,
}
impl Came {
    fn check(tools: &impl Tools, room: &str, round: &Round, keys: &Places, hashes: &Places, arrow: OpenedArrow) -> Self {
        let OpenedArrow { answer, secret, late } = arrow;
        let i = index(answer.seat);
        let fits = match (&keys[i], &hashes[i]) {
            (Some(key), Some(hash)) => {
                let Answer { path, leave_at, stamp, end_level, stroke_ms, hold, .. } = answer.clone();
                let draft = Draft { path, leave_at, stamp, end_level, stroke_ms, hold };
                answer.round_id == round.id && secret_is_long_enough(&secret) && fingerprint(tools, room, round, answer.seat, key, &draft, &secret) == *hash
            }
            _ => false,
        };
        Self { answer, secret, late, fits }
    }
}

fn seat_state(hash: &Option<String>, came: &Option<Came>) -> SeatState {
    match (hash, came) {
        (None, _) => SeatState::NoAnswer,
        (_, None) => SeatState::LockedNotOpened,
        (_, Some(c)) if !c.fits => SeatState::DidNotMatch,
        (_, Some(c)) if c.late => SeatState::OpenedLate,
        _ => SeatState::Answered,
    }
}
