//! A room with no server, as TEAM.PLAN.md section 20 says. `Coach` is the coach's device and `Phone` is one player's.
//! Neither has a line, a clock, a random number or any crypto of its own: they are told what happened, and say what to send.
//! A phone trusts nothing the coach's device says that it can check itself.
//! A phone whose app was closed comes back from the text `Phone::save` gave. Its private key is not in there: the phone's own key
//! store keeps that. Whoever holds the phone must store the text before anything in `send` leaves. The bridge in core/ffi does.
//! Not here: a coach's device whose app was closed.
mod coach;
mod line;
mod phone;
mod saved;
mod text;

pub use coach::{Coach, CoachEvent, CoachState, Sender, To};
pub use phone::{Goals, Own, Phone, PhoneEvent, PhoneState, Warning};
pub use saved::{Saved, Unusable};
pub use text::{base64url, from_base64url};

use protocol::{Answer, Draft, OpenedArrow, Places, Round, Seat, SeatState, code_bytes, commit_bytes};
use serde::{Deserialize, Serialize};
use std::{borrow::Cow, sync::LazyLock};

/// One of our own sentences, or the same one read back from what was saved.
pub type Text = Cow<'static, str>;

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
    fn signs_join() -> bool {
        false
    }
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
/// SHA-256 the one way `hex` writes it. The coach's device and the phones must agree, or one odd lock spoils the list for everyone.
fn is_fingerprint(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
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

/// What is wrong with this seat's drawing, or nothing. The rules are the room server's, `drawingFault` in server/src/rules.ts, in
/// the same order. Everyone checks with the round they signed, so every screen says the same.
fn drawing_fault(draft: &Draft, seat: Seat, round: &Round) -> Option<&'static str> {
    let limits = serde_json::json!({ "topSpeed": C.top_speed, "roundEndsAt": round.round_ends_at });
    match geometry::check_draft(&serde_json::to_string(draft).unwrap_or_default(), &limits.to_string()).as_str() {
        "ok" => {}
        "too-short" => return Some("That path is too short to read."),
        "scribble" => return Some("That path loops too much to read."),
        "too-far" => return Some("Nobody runs that far in this time."),
        _ => return Some("That is not a drawing we can read."),
    }
    let dot = round.scene.players.iter().find(|p| p.seat == Some(seat));
    let Some(dot) = dot.filter(|p| draft.path.first().is_some_and(|start| libm::hypot(start.x - p.x, start.y - p.y) <= C.tolerance)) else {
        return Some("The path must start at the player's own dot.");
    };
    (draft.hold && draft.end_level != dot.level).then_some("Staying put means staying on the same level.")
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Constants {
    top_speed: f64,
    tolerance: f64,
}
static C: LazyLock<Constants> = LazyLock::new(|| serde_json::from_str(include_str!("../../../contracts/constants.json")).expect("constants.json"));

/// An arrow that is the one its player locked, but not a drawing we can use. It is not in `answers`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RefusedArrow {
    pub seat: Seat,
    pub why: Text,
}

/// An arrow that came, and whether it is the one that was locked.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Came {
    answer: Answer,
    secret: String,
    late: bool,
    fits: bool,
    /// Why it cannot be used, though it fits.
    refused: Option<Text>,
}
impl Came {
    fn check(tools: &impl Tools, room: &str, round: &Round, keys: &Places, hashes: &Places, arrow: OpenedArrow) -> Self {
        let OpenedArrow { answer, secret, late } = arrow;
        let i = index(answer.seat);
        let Answer { path, leave_at, stamp, end_level, stroke_ms, hold, .. } = answer.clone();
        let draft = Draft { path, leave_at, stamp, end_level, stroke_ms, hold };
        let fits = match (&keys[i], &hashes[i]) {
            (Some(key), Some(hash)) => answer.round_id == round.id && secret_is_long_enough(&secret) && fingerprint(tools, room, round, answer.seat, key, &draft, &secret) == *hash,
            _ => false,
        };
        // A changed arrow is called changed, whatever it looks like. Only a real one can be refused.
        let refused = if fits { drawing_fault(&draft, answer.seat, round).map(Into::into) } else { None };
        Self { answer, secret, late, fits, refused }
    }
}
fn usable_answers(came: &[Option<Came>; 5]) -> Vec<Answer> {
    came.iter().flatten().filter(|c| c.fits && c.refused.is_none()).map(|c| c.answer.clone()).collect()
}
fn refused_arrows(came: &[Option<Came>; 5]) -> Vec<RefusedArrow> {
    came.iter().flatten().filter_map(|c| Some(RefusedArrow { seat: c.answer.seat, why: c.refused.clone()? })).collect()
}

fn seat_state(hash: &Option<String>, came: &Option<Came>) -> SeatState {
    match (hash, came) {
        (None, _) => SeatState::NoAnswer,
        (_, None) => SeatState::LockedNotOpened,
        (_, Some(c)) if !c.fits => SeatState::DidNotMatch,
        (_, Some(c)) if c.refused.is_some() => SeatState::Refused, // late or not
        (_, Some(c)) if c.late => SeatState::OpenedLate,
        _ => SeatState::Answered,
    }
}
