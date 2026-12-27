//! Every message goes out inside `{"msg": "<the message as text>", "signature": "..."}`, signed with its sender's key.
//! So nobody nearby can speak for the coach, whose key came with her code, or for a seat whose key is known.
use crate::{Tools, base64url, text};
use protocol::{NearbyMsg, encode_nearby_msg, message_bytes, parse_nearby_msg};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Signed {
    msg: String,
    signature: String,
}

pub fn write(tools: &impl Tools, room: &str, from: &str, msg: &NearbyMsg) -> String {
    let msg = encode_nearby_msg(msg);
    let signature = base64url(&tools.sign(&message_bytes(room, from, &msg)));
    serde_json::to_string(&Signed { msg, signature }).expect("text is always JSON")
}

/// Reads the message. Nothing has checked who sent it yet.
pub fn read(line: &str) -> Option<(NearbyMsg, Signed)> {
    let signed: Signed = serde_json::from_str(line).ok()?;
    Some((parse_nearby_msg(&signed.msg).ok()?, signed))
}

impl Signed {
    pub fn is_from(&self, tools: &impl Tools, room: &str, from: &str, key: &str) -> bool {
        verify(tools, key, &message_bytes(room, from, &self.msg), &self.signature)
    }
}

pub fn verify(tools: &impl Tools, key: &str, bytes: &[u8], signature: &str) -> bool {
    matches!((text::key(key), text::signature(signature)), (Some(k), Some(s)) if tools.verify(&k, bytes, &s))
}
