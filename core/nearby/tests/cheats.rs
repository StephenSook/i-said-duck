//! The cheats found on December 27, three of them in the first version of the plan, and the ones we cannot stop.
//! Cheats 1 to 5 must work on the old steps and fail on the new ones. The old steps are the real phone with one check taken out.
mod common;
use common::*;
use nearby::{Checks, Own, PhoneEvent, Real, Tools, room_code};
use p256::ecdsa::Signature;
use p256::elliptic_curve::{ops::Reduce, point::DecompressPoint, sec1::ToEncodedPoint};
use p256::{AffinePoint, ProjectivePoint, Scalar, U256};
use protocol::{Answer, Five, NearbyMsg, OpenedArrow, Places, SeatState};
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

/// The first version: whoever the coach's device calls dropped has dropped.
struct BelievesDropouts;
impl Checks for BelievesDropouts {
    fn opens_by_itself(signed: bool, _: usize) -> bool {
        signed
    }
}
/// The first version: keys came with no fingerprint before them.
struct NoKeyFingerprint;
impl Checks for NoKeyFingerprint {
    fn key_fits(_: bool) -> bool {
        true
    }
}
/// The first version: `opened` had no secrets, so a phone could not check an arrow.
struct NoSecrets;
impl Checks for NoSecrets {
    fn arrow_fits(_: bool) -> bool {
        true
    }
}

/// The second version: a list held only fingerprints, so nobody could tell a made-up lock from a real one.
struct NoLockSignatures;
impl Checks for NoLockSignatures {
    fn locks_are_real(_: bool) -> bool {
        true
    }
}

/// The third version: `join` was signed like every other message.
struct SignsJoin;
impl Checks for SignsJoin {
    fn signs_join() -> bool {
        true
    }
}

/// Phone 1 is told everyone else dropped, and the others that phone 1 did. Gives back whose arrows came out.
fn fake_dropouts<C: Checks>() -> (Vec<u8>, Liar<C>) {
    let mut l = Liar::<C>::new();
    l.lock(1);
    l.now = nearby::WAIT_MS;
    let for_one = l.hashes.clone();
    let signature = l.list(1, &for_one);
    let mut out = vec![];
    if l.signatures(1, &[signature, None, None, None, None]) {
        out.push(1); // the coach has arrow 1, and the others are still drawing
    }
    (2..=5).for_each(|n| l.lock(n));
    let for_the_rest = l.hashes.clone();
    let mut signatures: Places = Default::default();
    for n in 2..=5 {
        signatures[usize::from(n) - 1] = l.list(n, &for_the_rest);
    }
    out.extend((2..=5).filter(|&n| l.signatures(n, &signatures)));
    (out, l)
}
#[test]
fn cheat_1_fake_dropouts() {
    assert_eq!(fake_dropouts::<BelievesDropouts>().0, [1, 2, 3, 4, 5], "both sides open, on two lists");
    let (out, l) = fake_dropouts::<Real>();
    assert_eq!(out, [2, 3, 4, 5], "only the list with three signatures opens");
    assert_eq!(l.at[0].missing, Some((2..=5).map(seat).collect()), "phone 1 names who is missing");
}

/// Four keys of the coach's own device that give phone 1 the same digits as everyone else.
/// `search_for_the_same_digits` below found the last one, and it takes the same time on any run.
const FAKES: [u64; 4] = [201, 202, 203, FOUND];
const FOUND: u64 = 3_337_659;
const SEARCH_FROM: u64 = 1_000_000;

fn five(first: &Device, rest: [u64; 4]) -> Places {
    let rest = rest.map(|n| Some(Device::new(n).key()));
    let [a, b, c, d] = rest;
    [Some(first.key()), a, b, c, d]
}
/// Everything the coach's device needs is made up: phone 1 sees four seats that are all hers.
/// `before` is what she sent before she knew key 1. Gives back whether the digits matched, and whether arrow 1 came out.
fn same_digits<C: Checks>(before: [u64; 4]) -> (bool, bool) {
    let coach = Device::new(100);
    let honest = room_code(&coach.key(), &five(&Device::new(1), [2, 3, 4, 5]), sha256);
    let hash = |keys: Places| -> Places { std::array::from_fn(|i| keys[i].as_ref().map(|k| key_hash(i as u8 + 1, k))) };
    let mut l = Liar::<C>::hidden();
    l.tell(1, NearbyMsg::Joined { key_hashes: hash(five(&Device::new(1), before)) });
    // Now phone 1 has shown its key, and she can search for four that give the digits she wants.
    let shown = five(&Device::new(1), FAKES);
    l.tell(1, NearbyMsg::Keys { phone_keys: shown.clone() });
    let matched = l.at[0].digits.as_ref() == Some(&honest);
    if l.at[0].digits.is_none() {
        return (matched, false);
    }
    l.act(1, PhoneEvent::SameDigits);
    l.tell(1, NearbyMsg::Round { round: l.round.clone() });
    l.lock(1);
    let hashes: Places = std::array::from_fn(|i| if i == 0 { l.hashes[0].clone() } else { Some("0".repeat(64)) });
    let mut signatures: Places = Default::default();
    // The other four seats are hers here, so she signs their locks with their keys.
    let locks: Places = std::array::from_fn(|i| {
        let hash = hashes[i].as_ref()?;
        if i == 0 { l.locks[0].clone() } else { Some(sign_lock(&Device::new(FAKES[i - 1]), &coach, &shown, &l.round, i as u8 + 1, hash)) }
    });
    signatures[0] = l.list_with(1, &hashes, &locks);
    for (i, n) in FAKES.into_iter().enumerate() {
        signatures[i + 1] = Some(sign_list(&Device::new(n), &coach, &shown, &l.round, &hashes));
    }
    (matched, l.signatures(1, &signatures))
}
#[test]
fn cheat_2_keys_made_to_match_the_digits() {
    assert_eq!(same_digits::<NoKeyFingerprint>([2, 3, 4, 5]), (true, true), "the digits match, and arrow 1 is out");
    assert_eq!(same_digits::<Real>([2, 3, 4, 5]), (false, false), "the keys do not fit what she sent before");
    // With honest fingerprints for her own keys she has to choose them before she knows key 1, and then the digits are luck.
    let phone_1_in_another_room = Device::new(9);
    let honest = room_code(&Device::new(100).key(), &five(&phone_1_in_another_room, [2, 3, 4, 5]), sha256);
    assert_ne!(room_code(&Device::new(100).key(), &five(&phone_1_in_another_room, FAKES), sha256), honest);
}
#[test]
#[ignore = "run it by hand, with --release, to find FOUND again"]
fn search_for_the_same_digits() {
    let coach = Device::new(100).key();
    let honest = room_code(&coach, &five(&Device::new(1), [2, 3, 4, 5]), sha256);
    let base = five(&Device::new(1), [201, 202, 203, 204]);
    let next = AtomicU64::new(SEARCH_FROM);
    let found = AtomicU64::new(u64::MAX);
    std::thread::scope(|s| {
        for _ in 0..6 {
            s.spawn(|| {
                let mut keys = base.clone();
                while found.load(Relaxed) == u64::MAX {
                    let from = next.fetch_add(10_000, Relaxed);
                    // The next key is the last one plus one step, which is far quicker than making each from nothing.
                    let mut point = ProjectivePoint::GENERATOR * Scalar::from(from);
                    for n in from..from + 10_000 {
                        keys[4] = Some(nearby::base64url(point.to_affine().to_encoded_point(false).as_bytes()));
                        if room_code(&coach, &keys, sha256) == honest {
                            found.fetch_min(n, Relaxed);
                            break;
                        }
                        point += ProjectivePoint::GENERATOR;
                    }
                }
            });
        }
    });
    let found = found.into_inner();
    println!("FOUND = {found}, after {} tries", found - SEARCH_FROM);
    assert_eq!(found, FOUND);
}

/// The coach's device passes on what `change` makes of arrow 2. Gives back phones 1 and 2.
fn passed_on<C: Checks>(change: impl Fn(&mut Vec<OpenedArrow>)) -> Liar<C> {
    let mut l = Liar::<C>::new();
    (1..=5).for_each(|n| l.lock(n));
    let all = l.hashes.clone();
    let mut signatures: Places = Default::default();
    for n in 1..=5 {
        signatures[usize::from(n) - 1] = l.list(n, &all);
    }
    let mut arrows = vec![];
    for n in 1..=5 {
        assert!(l.signatures(n, &signatures));
        let NearbyMsg::Open { round_id, seat, draft: d, secret } = l.at[usize::from(n) - 1].send.iter().map(|m| read(m)).next_back().unwrap() else { panic!() };
        let answer = Answer { path: d.path, leave_at: d.leave_at, stamp: d.stamp, end_level: d.end_level, stroke_ms: d.stroke_ms, hold: d.hold, seat, round_id };
        arrows.push(OpenedArrow { answer, secret, late: false });
    }
    change(&mut arrows);
    for n in 1..=5 {
        l.tell(n, NearbyMsg::Opened { round_id: "round-1".into(), arrows: Five(arrows.clone()) });
    }
    l
}
#[test]
fn cheat_3_an_arrow_changed_on_the_way() {
    let swap = |arrows: &mut Vec<OpenedArrow>| arrows[1].answer.path[1].x = 1.0;
    let old = passed_on::<NoSecrets>(swap);
    assert_eq!((old.at[0].seats.unwrap()[1], old.at[0].answers[1].path[1].x), (SeatState::Answered, 1.0), "phone 1 shows her arrow as seat 2's");
    let new = passed_on::<Real>(swap);
    for n in [0, 1, 2, 3, 4] {
        assert_eq!(new.at[n].seats.unwrap()[1], SeatState::DidNotMatch);
        assert!(new.at[n].answers.iter().all(|a| a.seat != seat(2)));
    }
    assert_eq!((new.at[1].own, new.at[0].own), (Own::Changed, Own::Fine), "its owner is told");
}

/// We cannot stop this one. Only the owner's phone knows, and it says so.
#[test]
fn a_hidden_arrow_shows_on_its_owners_phone() {
    let l = passed_on::<Real>(|arrows| drop(arrows.remove(1)));
    assert!(l.at.iter().all(|p| p.seats.unwrap()[1] == SeatState::LockedNotOpened));
    assert_eq!((l.at[1].own, l.at[0].own), (Own::NotPassedOn, Own::Fine));
}

/// A fingerprint, and the signature that is said to go with it.
type Lock = (String, String);
/// Phones 1 to 3 lock at 5 seconds, and get a list where `rest` stands for seats 4 and 5. Gives back whose arrows came out.
fn five_seconds_in<C: Checks>(l: &mut Liar<C>, rest: [Lock; 2]) -> Vec<u8> {
    l.now = 5_000;
    (1..=3).for_each(|n| l.lock(n));
    let (mut hashes, mut locks) = (only(&l.hashes, &[1, 2, 3]), only(&l.locks, &[1, 2, 3]));
    for (i, (hash, signature)) in rest.into_iter().enumerate() {
        (hashes[i + 3], locks[i + 3]) = (Some(hash), Some(signature));
    }
    let signatures: Places = std::array::from_fn(|i| if i < 3 { l.list_with(i as u8 + 1, &hashes, &locks) } else { None });
    (1..=3).filter(|&n| l.signatures(n, &signatures)).collect()
}
/// Nothing came out, the phones say why, and the round still ends as it should: after 30 seconds, without seats 4 and 5.
fn is_stopped(mut l: Liar<Real>, out: Vec<u8>) {
    assert_eq!(out, [0u8; 0]);
    assert!(l.at[..3].iter().all(|p| p.warnings.iter().any(|w| w.text.contains("did not sign"))));
    l.now = nearby::WAIT_MS;
    assert!((1..=3).all(|n| l.act(n, PhoneEvent::Clock).send.is_empty()), "waiting does not make it right");
    let honest = only(&l.hashes, &[1, 2, 3]);
    let signatures: Places = std::array::from_fn(|i| if i < 3 { l.list(i as u8 + 1, &honest) } else { None });
    assert!((1..=3).all(|n| l.signatures(n, &signatures)));
    assert_eq!(l.at[0].seats.unwrap()[3], SeatState::NoAnswer, "nobody says seat 4 locked");
}

/// Found by Stephen. The list looks full, so nobody waits, while seat 4 is still drawing.
fn made_up_locks<C: Checks>() -> (Vec<u8>, Liar<C>) {
    let mut l = Liar::<C>::new();
    let hash = "a".repeat(64);
    // The best she can do is sign it herself.
    let rest = [4, 5].map(|n| (hash.clone(), sign_lock(&l.key, &l.key, &l.keys, &l.round, n, &hash)));
    let out = five_seconds_in(&mut l, rest);
    (out, l)
}
#[test]
fn cheat_4_a_made_up_lock_for_someone_still_drawing() {
    let (out, mut old) = made_up_locks::<NoLockSignatures>();
    assert_eq!((out, old.at[0].seats.unwrap()[3]), (vec![1, 2, 3], SeatState::LockedNotOpened));
    old.lock(4);
    assert!(old.at[3].locked, "seat 4 was still drawing");
    let (out, new) = made_up_locks::<Real>();
    is_stopped(new, out);
}

/// Nothing is made up here: seats 4 and 5 really locked, but on other words under the same round name.
/// So the signature on the `commit` message is good, and it would not be enough. The one on the lock covers the whole round.
fn locks_on_other_words<C: Checks>() -> (Vec<u8>, Liar<C>) {
    let mut l = Liar::<C>::shown(|n| {
        let mut r = round("round-1");
        if n > 3 {
            r.wording = "Other words.".into();
        }
        r
    });
    let rest = [4, 5].map(|n| {
        l.lock(n);
        let line: serde_json::Value = serde_json::from_str(&l.at[usize::from(n) - 1].send[0]).unwrap();
        let signature = nearby::from_base64url(line["signature"].as_str().unwrap()).unwrap().try_into().unwrap();
        let bytes = protocol::message_bytes(ROOM, &n.to_string(), line["msg"].as_str().unwrap());
        assert!(Device::new(100).verify(&Device::new(n.into()).raw(), &bytes, &signature), "the message is truly signed by its seat");
        real_lock(&l, n)
    });
    let out = five_seconds_in(&mut l, rest);
    (out, l)
}
fn real_lock<C>(l: &Liar<C>, n: u8) -> Lock {
    let i = usize::from(n) - 1;
    (l.hashes[i].clone().unwrap(), l.locks[i].clone().unwrap())
}
#[test]
fn cheat_4_cousin_a_real_lock_on_other_words() {
    assert_eq!(locks_on_other_words::<NoLockSignatures>().0, [1, 2, 3]);
    let (out, new) = locks_on_other_words::<Real>();
    is_stopped(new, out);
}

/// Seats 4 and 5 locked in round 1. Round 2 has the same words, and their old locks are shown again.
fn locks_from_an_earlier_round<C: Checks>() -> (Vec<u8>, Liar<C>) {
    let mut l = Liar::<C>::new();
    let rest = [4, 5].map(|n| {
        l.lock(n);
        real_lock(&l, n)
    });
    l.round = round("round-2");
    assert_eq!(l.round.wording, round("round-1").wording);
    (1..=5).for_each(|n| _ = l.tell(n, NearbyMsg::Round { round: round("round-2") }));
    let out = five_seconds_in(&mut l, rest);
    (out, l)
}
#[test]
fn cheat_4_cousin_a_real_lock_from_an_earlier_round() {
    assert_eq!(locks_from_an_earlier_round::<NoLockSignatures>().0, [1, 2, 3]);
    let (out, new) = locks_from_an_earlier_round::<Real>();
    is_stopped(new, out);
}

type SignsAs = fn(&Liar<Real>, &Device, &str) -> String;
/// Every other signature seat 4 gives, and seat 3's own lock, shown as the lock of seat 4.
#[test]
fn no_other_signature_passes_as_a_lock_and_no_lock_as_another() {
    let four = Device::new(4);
    let hash = "a".repeat(64);
    let tries: [SignsAs; 5] = [
        |l, by, hash| sign_list(by, &l.key, &l.keys, &l.round, &[None, None, None, Some(hash.into()), None]),
        |l, by, hash| nearby::base64url(&by.sign(&protocol::message_bytes(ROOM, "4", &format!("{}{hash}", l.round.id)))),
        |_, by, hash| nearby::base64url(&by.sign(&protocol::key_bytes(ROOM, seat(4), hash))),
        |l, by, hash| sign_lock(by, &l.key, &l.keys, &l.round, 5, hash),
        |l, by, hash| nearby::base64url(&by.sign(&protocol::lock_bytes(ROOM, &l.key.key(), &l.keys, &l.round, seat(4), hash)[15..])), // no label
    ];
    for sign in tries {
        let mut l = Liar::<Real>::new();
        let five = (hash.clone(), sign_lock(&Device::new(5), &l.key, &l.keys, &l.round, 5, &hash));
        let bad = (hash.clone(), sign(&l, &four, &hash));
        let out = five_seconds_in(&mut l, [bad, five]);
        is_stopped(l, out);
    }
    let mut l = Liar::<Real>::new();
    l.lock(3);
    let copied = real_lock(&l, 3);
    let five = (hash.clone(), sign_lock(&Device::new(5), &l.key, &l.keys, &l.round, 5, &hash));
    l = Liar::new();
    let out = five_seconds_in(&mut l, [copied, five]);
    is_stopped(l, out);
    // And the other way round: a lock is no signature on a list.
    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    let all = l.hashes.clone();
    assert!(l.list(1, &all).is_some());
    let locks = l.locks.clone();
    assert!(!l.signatures(1, &locks) && !l.at[0].warnings.is_empty());
}

/// We cannot stop this one. After 30 seconds the round closes, and only the coach's device can tell seat 4 so.
#[test]
fn an_answer_after_a_hidden_close_counts_for_nobody() {
    let mut l = Liar::<Real>::new();
    l.now = nearby::WAIT_MS;
    (1..=3).for_each(|n| l.lock(n));
    let closed = l.hashes.clone();
    let signatures: Places = std::array::from_fn(|i| if i < 3 { l.list(i as u8 + 1, &closed) } else { None });
    assert!((1..=3).all(|n| l.signatures(n, &signatures)));
    l.lock(4);
    let with_four = l.hashes.clone();
    assert!((1..=3).all(|n| l.list(n, &with_four).is_none()), "the others signed already");
    assert_eq!(l.at[0].seats.unwrap()[3], SeatState::NoAnswer);
    let alone: Places = [None, None, None, l.list(4, &with_four), None];
    assert!(!l.signatures(4, &alone) && l.at[3].missing.as_ref().is_some_and(|m| m.len() == 4), "seat 4 is told who is missing");
}
/// We cannot stop this one either. Nothing signed says when an arrow came.
#[test]
fn the_coachs_device_can_call_an_arrow_late() {
    let l = passed_on::<Real>(|arrows| arrows[1].late = true);
    assert_eq!(l.at[0].seats.unwrap()[1], SeatState::OpenedLate);
}

/// Now that a late signature opens a phone by itself, the coach's device tries to make up the third one.
/// Phones 1 and 2 signed the full list. Seat 3 really signed too, but another list, or the full one in another round.
#[test]
fn a_late_signature_counts_only_for_the_list_it_was_made_for() {
    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    l.now = nearby::WAIT_MS;
    let all = l.hashes.clone();
    let without_five = only(&all, &[1, 2, 3, 4]);
    let two: Places = [l.list(1, &all), l.list(2, &all), None, None, None];
    let other_list = l.list(3, &without_five).expect("phone 3 cannot know yet");
    let by_three = |round: &protocol::Round| sign_list(&Device::new(3), &l.key, &l.keys, round, &all);
    let (earlier_round, right) = (by_three(&round("round-0")), by_three(&l.round));
    assert!(!l.signatures(1, &two) && l.at[0].missing.as_ref().is_some_and(|m| m.len() == 3));
    let place = |i: usize, signature: &Option<String>| {
        let mut out = two.clone();
        out[i] = signature.clone();
        out
    };
    let tries = [
        place(2, &Some(other_list)),
        place(2, &Some(earlier_round)),
        place(2, &two[0]),              // seat 1's own, once more
        place(3, &Some(right.clone())), // seat 3's, shown as seat 4's
        place(2, &l.locks[2].clone()),  // seat 3's lock
    ];
    for signatures in tries {
        assert!(!l.signatures(1, &signatures) && l.at[0].fault.is_some());
        // Nothing of it was kept, so two are still two.
        assert!(!l.signatures(1, &two) && l.at[0].missing == Some(vec![seat(3), seat(4), seat(5)]));
    }
    assert!(!l.signatures(1, &[two[0].clone(), None, None, None, None]) && l.at[0].missing.as_ref().is_some_and(|m| m.len() == 3), "the same seat is not counted twice");
    assert!(l.signatures(1, &place(2, &Some(right))), "the right one opens it, with no tap");
}

/// The coach's device cannot use the check on the arrow itself. A changed arrow is still called changed, and not refused,
/// and a refused one that its player really locked cannot be swapped for a better one.
#[test]
fn a_refused_arrow_and_a_changed_one_are_not_mixed_up() {
    let changed = passed_on::<Real>(|arrows| arrows[1].answer.path[1].x = 702.0);
    assert!(changed.at.iter().all(|p| p.seats.unwrap()[1] == SeatState::DidNotMatch && p.refused.is_empty()));
    assert_eq!(changed.at[1].own, Own::Changed);

    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    let mut far = draft(2);
    far.path[1].x = 702.0;
    let hash = hex(&sha256(&protocol::commit_bytes(ROOM, "round-1", &l.round.wording, seat(2), &Device::new(2).key(), &far, &secret(2))));
    l.locks[1] = Some(sign_lock(&Device::new(2), &l.key, &l.keys, &l.round, 2, &hash));
    l.hashes[1] = Some(hash);
    let all = l.hashes.clone();
    l.list(1, &all).expect("the lock is real");
    let signatures: Places = std::array::from_fn(|i| Some(sign_list(&Device::new(i as u64 + 1), &l.key, &l.keys, &l.round, &all)));
    assert!(l.signatures(1, &signatures));
    let show = |l: &mut Liar<Real>, d: protocol::Draft| {
        let answer =
            Answer { path: d.path, leave_at: d.leave_at, stamp: d.stamp, end_level: d.end_level, stroke_ms: d.stroke_ms, hold: d.hold, seat: seat(2), round_id: "round-1".into() };
        l.tell(1, NearbyMsg::Opened { round_id: "round-1".into(), arrows: Five(vec![OpenedArrow { answer, secret: secret(2), late: false }]) });
        (l.at[0].refused.len(), l.at[0].answers.len(), l.at[0].seats.unwrap()[1])
    };
    assert_eq!(show(&mut l, far), (1, 0, SeatState::Refused));
    assert_eq!(show(&mut l, draft(2)), (1, 0, SeatState::Refused), "it stays refused");
}

/// The two keys that could have made this signature. Anyone who hears a signed message can work them out.
fn keys_from_a_signature(from: &str, line: &str) -> Vec<String> {
    let line: serde_json::Value = serde_json::from_str(line).unwrap();
    let raw = nearby::from_base64url(line["signature"].as_str().unwrap_or("")).unwrap_or_default();
    let Ok(signature) = Signature::from_slice(&raw) else { return vec![] };
    let hash = sha256(&protocol::message_bytes(ROOM, from, line["msg"].as_str().unwrap()));
    let z = <Scalar as Reduce<U256>>::reduce_bytes(&hash.into());
    let (r, s) = signature.split_scalars();
    let keys = [0, 1].into_iter().filter_map(|odd| Option::<AffinePoint>::from(AffinePoint::decompress(&signature.r().to_bytes(), odd.into())));
    keys.map(|point| {
        let key = (ProjectivePoint::from(point) * *s - ProjectivePoint::GENERATOR * z) * r.invert().unwrap();
        nearby::base64url(key.to_affine().to_encoded_point(false).as_bytes())
    })
    .collect()
}
/// What the coach's device learns about key 1 from everything phone 1 sends before the list of who is in.
fn key_known_before_the_list<C: Checks>() -> Option<String> {
    let mut l = Liar::<C>::hidden();
    let mut sent = vec![];
    for _ in 0..2 {
        sent.extend(l.act(1, PhoneEvent::Connected).send.clone()); // the second one is after a drop
    }
    // Asking in the wrong order gives her nothing more.
    let round = l.round.clone();
    for early in [NearbyMsg::Keys { phone_keys: Default::default() }, NearbyMsg::Round { round }, NearbyMsg::Joined { key_hashes: Default::default() }] {
        sent.extend(l.tell(1, early).send.clone());
    }
    let NearbyMsg::Join { key_hash: sealed, .. } = read(&sent[0]) else { panic!() };
    sent.iter().flat_map(|line| keys_from_a_signature("1", line)).find(|key| key_hash(1, key) == sealed)
}
/// Found by Stephen. The fingerprint of a key comes before the key, but `join` was signed with that key, and a signature gives it
/// away. So she could search for keys with the right digits first, and send their fingerprints after.
fn searched_before_the_list<C: Checks>() -> (bool, bool) {
    // Without key 1 she has nothing to search with, so she has to choose her keys first.
    let before = if key_known_before_the_list::<C>().is_some() { FAKES } else { [201, 202, 203, 204] };
    same_digits::<C>(before)
}
#[test]
fn cheat_5_the_first_message_gives_the_key_away() {
    assert_eq!(key_known_before_the_list::<SignsJoin>(), Some(Device::new(1).key()));
    assert_eq!(searched_before_the_list::<SignsJoin>(), (true, true), "the digits match, and arrow 1 is out");
    assert_eq!(key_known_before_the_list::<Real>(), None);
    assert_eq!(searched_before_the_list::<Real>(), (false, false));
}

/// Found by Stephen. The others are shown first, then a wrong arrow comes for seat 2, then the right one. The wrong one took the
/// place, so the right one no longer looked late. Its close cousin: the wrong one comes together with the others.
#[test]
fn cheat_6_a_wrong_arrow_first_does_not_hide_that_the_right_one_was_late() {
    for wrong_comes_with_the_others in [false, true] {
        let mut right = None;
        let mut l = passed_on::<Real>(|arrows| {
            if wrong_comes_with_the_others {
                arrows[1].answer.leave_at = 2.0;
            } else {
                arrows.remove(1);
            }
        });
        let mut show = |change: fn(&mut OpenedArrow)| {
            let d = draft(2);
            let answer = Answer {
                path: d.path,
                leave_at: d.leave_at,
                stamp: d.stamp,
                end_level: d.end_level,
                stroke_ms: d.stroke_ms,
                hold: d.hold,
                seat: seat(2),
                round_id: "round-1".into(),
            };
            let mut arrow = OpenedArrow { answer, secret: secret(2), late: false }; // she says it was on time
            change(&mut arrow);
            l.tell(1, NearbyMsg::Opened { round_id: "round-1".into(), arrows: Five(vec![arrow]) }).seats.unwrap()[1]
        };
        assert_eq!(show(|a| a.answer.leave_at = 3.0), SeatState::DidNotMatch);
        assert_eq!(*right.insert(show(|_| ())), SeatState::OpenedLate);
        assert_eq!(show(|a| a.answer.leave_at = 3.0), SeatState::OpenedLate, "a right arrow is never replaced");
        assert_eq!(show(|_| ()), right.unwrap(), "sent again, it stays late");
    }
}

/// Another arrow from seat 1's own dot, for when the first one was not so good.
fn better() -> protocol::Draft {
    let mut other = draft(1);
    other.path[1].x = 22.5;
    other
}
/// The player closes the app, puts back an old copy of what it stored, and locks another arrow. The phone cannot know.
/// An honest coach's device keeps the first lock, so all it does is leave that player out.
#[test]
fn an_old_copy_of_the_phone_cannot_swap_an_arrow() {
    let mut t = Table::<Real>::drawing(5);
    let old = reopened(&t.phones[0], 1, 0);
    t.lock(1);
    let first = t.sent.last().unwrap().1.clone();
    t.phones[0] = old;
    t.phone(1, PhoneEvent::Lock { draft: better(), secret: secret(6) });
    let second = t.sent.last().unwrap().1.clone();
    assert!(matches!((read(&first), read(&second)), (NearbyMsg::Commit { hash: a, .. }, NearbyMsg::Commit { hash: b, .. }) if a != b), "it did sign a second lock");
    assert!(t.coach_at.fault.as_ref().unwrap().contains("The first one stays"));
    (2..=5).for_each(|n| t.lock(n));
    assert!(t.at[0].seats.is_none() && t.at[0].warnings.iter().any(|w| w.text.contains("does not have your answer")));
    t.coach(nearby::CoachEvent::GoOn);
    t.coach(nearby::CoachEvent::GoOn);
    for p in &t.at[1..] {
        assert_eq!(p.seats.unwrap(), [SeatState::LockedNotOpened, SeatState::Answered, SeatState::Answered, SeatState::Answered, SeatState::Answered]);
    }
}

/// We cannot stop this one. The coach's device helps, and phone 1 goes back to an old copy. It signs two locks and two lists, so
/// each group of three sees three signatures and opens, on another list than the other group.
#[test]
fn with_the_coachs_help_an_old_copy_signs_for_two_groups() {
    let mut l = Liar::<Real>::new();
    let old = reopened(&l.phones[0], 1, 0);
    (1..=5).for_each(|n| l.lock(n));
    let one = only(&l.hashes, &[1, 2, 3]);
    l.now = nearby::WAIT_MS;
    let mut signatures: Places = std::array::from_fn(|i| if i < 3 { l.list(i as u8 + 1, &one) } else { None });
    assert!((1..=3).all(|n| l.signatures(n, &signatures)));

    l.phones[0] = old;
    l.act(1, PhoneEvent::Lock { draft: better(), secret: secret(6) });
    let NearbyMsg::Commit { hash, signature, .. } = read(&l.at[0].send[0]) else { panic!() };
    assert_ne!(Some(&hash), one[0].as_ref());
    (l.hashes[0], l.locks[0]) = (Some(hash), Some(signature));
    let two = only(&l.hashes, &[1, 4, 5]);
    signatures = std::array::from_fn(|i| if i == 1 || i == 2 { None } else { l.list(i as u8 + 1, &two) });
    assert!([1, 4, 5].iter().all(|&n| l.signatures(n, &signatures)));
}
