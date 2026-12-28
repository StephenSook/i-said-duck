use crate::{Invite, Warning, hex, line, phone::Open};
use protocol::Places;
use serde::{Deserialize, Serialize};

/// What a phone needs to come back after its app was closed, read from the text `Phone::save` gave.
/// The private key is not in here. It is in the phone's own key store.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Saved {
    pub(crate) invite: Invite,
    pub(crate) key: String,
    pub(crate) key_hashes: Option<Places>,
    pub(crate) keys: Option<Places>,
    pub(crate) same_digits: bool,
    pub(crate) now: Option<Open>,
    pub(crate) past: Vec<String>,
    pub(crate) said: Vec<line::Signed>,
    pub(crate) fault: Option<String>,
    pub(crate) warnings: Vec<Warning>,
}

/// Why a phone cannot come back from this text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unusable {
    /// Cut short, changed, or not one of ours.
    Damaged,
    OtherRoom,
    /// The right room, and another seat or another code for it.
    OtherSeat,
    /// The key in this phone's key store is not the one this was saved with.
    OtherKey,
}

/// The fingerprint finds damage. It does not stop the phone's owner, who could make a new one.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Sealed {
    format: u32,
    sha256: String,
    state: String,
}
/// Raise this when `Saved` changes, so an app that was updated in the middle of a room does not guess.
const FORMAT: u32 = 1;

impl Saved {
    /// `invite` is the code of the room and the seat this phone wants to come back to.
    pub fn read(text: &str, invite: &Invite, sha256: impl Fn(&[u8]) -> [u8; 32]) -> Result<Self, Unusable> {
        let sealed: Sealed = serde_json::from_str(text).map_err(|_| Unusable::Damaged)?;
        if sealed.format != FORMAT || sealed.sha256 != hex(&sha256(sealed.state.as_bytes())) {
            return Err(Unusable::Damaged);
        }
        let saved: Self = serde_json::from_str(&sealed.state).map_err(|_| Unusable::Damaged)?;
        if (&saved.invite.room, &saved.invite.room_key) != (&invite.room, &invite.room_key) {
            return Err(Unusable::OtherRoom);
        }
        if saved.invite != *invite {
            return Err(Unusable::OtherSeat);
        }
        Ok(saved)
    }
    pub(crate) fn write(&self, sha256: impl Fn(&[u8]) -> [u8; 32]) -> String {
        let state = serde_json::to_string(self).expect("these shapes are always JSON");
        let sha256 = hex(&sha256(state.as_bytes()));
        serde_json::to_string(&Sealed { format: FORMAT, sha256, state }).expect("text is always JSON")
    }
}
