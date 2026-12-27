use crate::{Draft, Goal, Seat};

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

fn number(n: f64) -> [u8; 8] {
    assert!(n.is_finite(), "a fingerprint needs real numbers");
    (if n == 0.0 { 0.0 } else { n }).to_be_bytes()
}
