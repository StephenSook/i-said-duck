use crate::{Draft, Goal, Places, Round, Seat};

/// Each part has its length in front, as four bytes, biggest first. So no two different lists give the same bytes.
fn join_parts(parts: &[&[u8]]) -> Vec<u8> {
    let mut out = Vec::new();
    for part in parts {
        let length = u32::try_from(part.len()).expect("a part is under 4 GB");
        out.extend(length.to_be_bytes());
        out.extend(*part);
    }
    out
}

/// The coach's seal. The same bytes as `sealBytes` in contracts/src/seal.ts.
/// Goals go in the order she marked them, each as who|how|grade, joined by commas.
pub fn seal_bytes(room: &str, round: &str, wording: &str, goals: &[Goal], salt: &str) -> Vec<u8> {
    let goals: Vec<String> = goals.iter().map(|g| format!("{}|{}|{}", word(&g.who), word(&g.how), word(&g.grade))).collect();
    join_parts(&[room, round, wording, &goals.join(","), salt].map(str::as_bytes))
}

/// The name a choice has on the line, such as `clear-with-ability`.
fn word(choice: &impl serde::Serialize) -> String {
    match serde_json::to_value(choice) {
        Ok(serde_json::Value::String(name)) => name,
        _ => unreachable!("every choice in a goal is a plain name"),
    }
}

/// A player's fingerprint, before SHA-256. contracts/fixtures/commit.json holds worked examples.
/// The website, iPhone and Android all depend on this, so these rules never change:
///
/// - Fourteen parts, always all of them, in this order: the fixed text `duck-commit-1`, room, round, wording, seat, key, path, leaveAt, ability,
///   ability time, endLevel, strokeMs, hold, secret.
/// - The fixed text says what these bytes are and which version of the rules made them. New rules need a new number.
/// - Each part has its length in front: how many bytes, as a four-byte whole number, biggest byte first.
/// - Text is UTF-8, exactly as it was sent. `key` and `secret` are the text on the line, not decoded.
/// - Every number, also seat and endLevel, is a 64-bit float (IEEE 754), eight bytes, biggest byte first.
///   Nothing is rounded. Minus zero is written as zero, because JSON from JavaScript loses the minus.
/// - `path` is x then y for each point, with nothing in between.
/// - With no ability, both ability parts are empty.
/// - `strokeMs` left out is an empty part. Otherwise it is one byte 1, then the numbers, so an empty list still counts as sent.
/// - `hold` is an empty part when left out, and one byte 1 when set.
/// - The secret is 32 random bytes in base64url, made new for each lock. Without it others could try likely arrows
///   until one gives the same fingerprint. `core/nearby` must refuse a shorter one when an answer is opened.
///
/// # Panics
/// On a number that is not finite. No message can carry one, so only a draft built by hand can.
#[allow(clippy::too_many_arguments)] // the plan fixes this list
pub fn commit_bytes(room: &str, round: &str, wording: &str, seat: Seat, key: &str, draft: &Draft, secret: &str) -> Vec<u8> {
    let path: Vec<u8> = draft.path.iter().flat_map(|p| [number(p.x), number(p.y)]).flatten().collect();
    let (ability, at) = match &draft.stamp {
        Some(stamp) => (stamp.ability.as_bytes(), number(stamp.at).to_vec()),
        None => (&[][..], vec![]),
    };
    let stroke = match &draft.stroke_ms {
        Some(times) => std::iter::once(1).chain(times.iter().flat_map(|&t| number(t))).collect(),
        None => vec![],
    };
    join_parts(&[
        b"duck-commit-1",
        room.as_bytes(),
        round.as_bytes(),
        wording.as_bytes(),
        &number(u8::from(seat).into()),
        key.as_bytes(),
        &path,
        &number(draft.leave_at),
        ability,
        &at,
        &number(draft.end_level.into()),
        &stroke,
        if draft.hold { &[1] } else { &[] },
        secret.as_bytes(),
    ])
}

/// What a phone fingerprints before it shows its key. It holds for one room and one seat, so nobody can use a copy of it.
/// Here and below, `key` is the text on the line, and a seat is its number as text.
pub fn key_bytes(room: &str, seat: Seat, key: &str) -> Vec<u8> {
    join_parts(&[b"duck-key-1", room.as_bytes(), u8::from(seat).to_string().as_bytes(), key.as_bytes()])
}

/// What the six digits are made from: the coach's key and all five places. An empty seat is an empty part.
pub fn code_bytes(room_key: &str, phone_keys: &Places) -> Vec<u8> {
    let mut parts = vec![&b"duck-code-1"[..], room_key.as_bytes()];
    parts.extend(phone_keys.iter().map(|k| k.as_deref().unwrap_or("").as_bytes()));
    join_parts(&parts)
}

/// What a phone signs when the round is closed. It covers the room, the coach's key, the five phone keys, everything in the round
/// (so the words, the map and the coach's seal) and the five places. If any of it differs between two phones, their signatures do not fit.
/// The round is written by this code on every phone, so its text is the same everywhere.
pub fn list_bytes(room: &str, room_key: &str, phone_keys: &Places, round: &Round, hashes: &Places) -> Vec<u8> {
    let round = serde_json::to_vec(round).expect("a round is always JSON");
    let mut parts = vec![&b"duck-list-1"[..], room.as_bytes(), room_key.as_bytes(), &round];
    parts.extend(phone_keys.iter().chain(hashes).map(|p| p.as_deref().unwrap_or("").as_bytes()));
    join_parts(&parts)
}

/// What a phone signs when it locks. It covers everything `list_bytes` covers about the round, then the seat and its fingerprint.
/// So a lock cannot be made up for a seat, and one from another round, other words or another seat does not fit.
/// Its label keeps it apart from every other signature here.
pub fn lock_bytes(room: &str, room_key: &str, phone_keys: &Places, round: &Round, seat: Seat, hash: &str) -> Vec<u8> {
    let round = serde_json::to_vec(round).expect("a round is always JSON");
    let seat = u8::from(seat).to_string();
    let mut parts = vec![&b"duck-lock-1"[..], room.as_bytes(), room_key.as_bytes(), &round];
    parts.extend(phone_keys.iter().map(|p| p.as_deref().unwrap_or("").as_bytes()));
    parts.extend([seat.as_bytes(), hash.as_bytes()]);
    join_parts(&parts)
}

/// What a device signs around each message. `from` is `coach`, or the number of the seat.
pub fn message_bytes(room: &str, from: &str, json: &str) -> Vec<u8> {
    join_parts(&[b"duck-message-1", room.as_bytes(), from.as_bytes(), json.as_bytes()])
}

fn number(n: f64) -> [u8; 8] {
    assert!(n.is_finite(), "a fingerprint needs real numbers");
    (if n == 0.0 { 0.0 } else { n }).to_be_bytes()
}
