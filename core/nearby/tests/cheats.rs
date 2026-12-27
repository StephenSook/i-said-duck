//! The three cheats found in the first version of the plan on December 27, and the ones we cannot stop.
//! Each of the three must work on the old steps and fail on the new ones. The old steps are the real phone with one check taken out.
mod common;
use common::*;
use nearby::{Checks, Own, PhoneEvent, Real, Tools, room_code};
use p256::elliptic_curve::sec1::ToEncodedPoint;
use p256::{ProjectivePoint, Scalar};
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
    signatures[0] = l.list(1, &hashes);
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

/// Phones 1 to 3 lock at 5 seconds, and get a list where `rest` stands for seats 4 and 5. Gives back whose arrows came out.
fn five_seconds_in(l: &mut Liar<Real>, rest: [Option<String>; 2]) -> Vec<u8> {
    l.now = 5_000;
    (1..=3).for_each(|n| l.lock(n));
    let mut hashes = only(&l.hashes, &[1, 2, 3]);
    let [four, five] = rest;
    (hashes[3], hashes[4]) = (four, five);
    let signatures: Places = std::array::from_fn(|i| if i < 3 { l.list(i as u8 + 1, &hashes) } else { None });
    (1..=3).filter(|&n| l.signatures(n, &signatures)).collect()
}
/// Found by Stephen on December 27. NOT FIXED YET: this is what today's phone does.
#[test]
fn cheat_4_works_today_a_made_up_lock_for_someone_still_drawing() {
    let mut l = Liar::<Real>::new();
    let made_up = || Some("a".repeat(64));
    assert_eq!(five_seconds_in(&mut l, [made_up(), made_up()]), [1, 2, 3], "the list looks full, so nobody waits");
    assert_eq!(l.at[0].seats.unwrap()[3], SeatState::LockedNotOpened, "phone 1 says seat 4 locked, and it did not");
    l.lock(4);
    assert!(l.at[3].locked, "seat 4 was still drawing");
}
/// A cousin of cheat 4, NOT FIXED YET. Nothing is made up: seats 4 and 5 really locked, but on other words under the same round name.
/// So a list that only carries the signed `commit` messages does not stop it. The signature has to cover the whole round.
#[test]
fn cheat_4_cousin_works_today_a_real_lock_on_other_words() {
    let mut l = Liar::<Real>::shown(|n| {
        let mut r = round("round-1");
        if n > 3 {
            r.wording = "Other words.".into();
        }
        r
    });
    let real = [4, 5].map(|n| {
        l.lock(n);
        let line: serde_json::Value = serde_json::from_str(&l.at[usize::from(n) - 1].send[0]).unwrap();
        let signature = nearby::from_base64url(line["signature"].as_str().unwrap()).unwrap().try_into().unwrap();
        let bytes = protocol::message_bytes(ROOM, &n.to_string(), line["msg"].as_str().unwrap());
        assert!(Device::new(100).verify(&Device::new(n.into()).raw(), &bytes, &signature), "the lock is truly signed by its seat");
        l.hashes[usize::from(n) - 1].clone()
    });
    assert_eq!(five_seconds_in(&mut l, real), [1, 2, 3]);
    // Now seat 4 gets the words the others answered, and has not answered them yet.
    let mut next = round("round-2");
    next.wording = l.round.wording.clone();
    l.tell(4, NearbyMsg::Round { round: next });
    l.act(4, PhoneEvent::Lock { draft: draft(4), secret: secret(4) });
    assert!(l.at[3].locked);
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
