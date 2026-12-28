//! Every message goes out inside `{"msg": "<the message as text>", "signature": "..."}`, signed with its sender's key.
//! So nobody nearby can speak for the coach, whose key came with her code, or for a seat whose key is known.
//! Only `join` has no signature. Anyone can work out a key from its signature, and the list of who is in must come before any key.
use crate::{Tools, base64url, text};
use protocol::{NearbyMsg, Places, Round, encode_nearby_msg, lock_bytes, message_bytes, parse_nearby_msg};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Signed {
    msg: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    signature: Option<String>,
}

pub fn sign(tools: &impl Tools, room: &str, from: &str, msg: String) -> Signed {
    let signature = Some(base64url(&tools.sign(&message_bytes(room, from, &msg))));
    Signed { msg, signature }
}
pub fn write(tools: &impl Tools, room: &str, from: &str, msg: &NearbyMsg) -> String {
    sign(tools, room, from, encode_nearby_msg(msg)).text()
}
pub fn write_unsigned(msg: &NearbyMsg) -> String {
    Signed { msg: encode_nearby_msg(msg), signature: None }.text()
}

/// Reads the message. Nothing has checked who sent it yet.
pub fn read(line: &str) -> Option<(NearbyMsg, Signed)> {
    let signed: Signed = serde_json::from_str(line).ok()?;
    Some((parse_nearby_msg(&signed.msg).ok()?, signed))
}

impl Signed {
    pub fn holds(&self, msg: &str) -> bool {
        self.msg == msg
    }
    pub fn text(&self) -> String {
        serde_json::to_string(self).expect("text is always JSON")
    }
    pub fn is_from(&self, tools: &impl Tools, room: &str, from: &str, key: &str) -> bool {
        self.signature.as_ref().is_some_and(|signature| verify(tools, key, &message_bytes(room, from, &self.msg), signature))
    }
}

pub fn verify(tools: &impl Tools, key: &str, bytes: &[u8], signature: &str) -> bool {
    matches!((text::key(key), text::signature(signature)), (Some(k), Some(s)) if tools.verify(&k, bytes, &s))
}

/// True when every place has a fingerprint that its own seat signed for this very round, or has nothing at all.
pub fn locks_are_real(tools: &impl Tools, room: &str, room_key: &str, keys: &Places, round: &Round, hashes: &Places, signatures: &Places) -> bool {
    crate::seats().all(|seat| {
        let i = crate::index(seat);
        match (&hashes[i], &signatures[i], &keys[i]) {
            (None, None, _) => true,
            (Some(hash), Some(signature), Some(key)) => verify(tools, key, &lock_bytes(room, room_key, keys, round, seat, hash), signature),
            _ => false,
        }
    })
}
