//! The rules of TEAM.PLAN.md section 20, one test each.
mod common;
use common::*;
use nearby::{CoachEvent, Goals, Own, PhoneEvent, Real, Sender, WAIT_MS, from_base64url, room_code};
use protocol::{NearbyMsg, Places, SeatState::*};
use serde_json::json;

type T = Table<Real>;

#[test]
fn an_honest_round_opens_everything_at_once() {
    let mut t = T::drawing(5);
    assert_eq!((t.at[0].phones_in, t.coach_at.phones_in), (Some(5), 5));
    assert!(t.at.iter().all(|p| p.digits.is_some() && p.digits == t.coach_at.digits));
    (1..=4).for_each(|n| t.lock(n));
    assert_eq!(t.coach_at.locked_count, 4);
    let lines: Vec<_> = t.sent.iter().map(|(_, l)| l.clone()).collect();
    assert!(!has_arrow(&lines) && !lines.iter().any(|l| l.contains("701")), "an arrow left a phone while seat 5 was drawing");
    t.lock(5);
    for p in &t.at {
        assert_eq!((p.seats, p.answers.len(), &p.goals, p.own), (Some([Answered; 5]), 5, &Goals::Opened(goals("ignore")), Own::Fine), "{:?}", p.fault);
    }
    assert_eq!(t.coach_at.answers, t.at[0].answers);
}

#[test]
fn changed_arrow_is_caught() {
    let mut t = T::drawing(5);
    (1..=4).for_each(|n| t.lock(n));
    t.up[1] = false; // the real phone 2 is replaced by one that sends another arrow
    t.lock(5);
    let me = Device::new(2);
    let signature = sign_list(&me, &Device::new(100), &keys(5), &sealed(), &list(&t));
    t.coach(CoachEvent::Got(me.says("2", &NearbyMsg::ListSigned { round_id: "round-1".into(), seat: seat(2), signature })));
    t.coach(CoachEvent::Got(me.says("2", &NearbyMsg::Open { round_id: "round-1".into(), seat: seat(2), draft: draft(4), secret: secret(2) })));
    for n in [0, 2, 3, 4] {
        assert_eq!(t.at[n].seats, Some([Answered, DidNotMatch, Answered, Answered, Answered]));
        assert_eq!(t.at[n].answers.len(), 4, "an arrow that does not match is not drawn");
    }
}

#[test]
fn copied_fingerprint_fails() {
    let mut t = T::drawing(5);
    t.lock(1);
    let copy = t.sent.iter().find_map(|(_, l)| if let NearbyMsg::Commit { hash, .. } = read(l) { Some(hash) } else { None }).unwrap();
    let me = Device::new(2);
    t.up[1] = false;
    t.coach(CoachEvent::Got(me.says("2", &NearbyMsg::Commit { round_id: "round-1".into(), seat: seat(2), hash: copy.clone(), signature: lock_of(2, &copy) })));
    (3..=5).for_each(|n| t.lock(n));
    let mut hashes = list(&t); // what the real phones sent, so the copy is not in it
    hashes[1] = Some(copy);
    let signature = sign_list(&me, &Device::new(100), &keys(5), &sealed(), &hashes);
    t.coach(CoachEvent::Got(me.says("2", &NearbyMsg::ListSigned { round_id: "round-1".into(), seat: seat(2), signature })));
    // It has seen arrow 1 by now, and sends the very same arrow and secret.
    t.coach(CoachEvent::Got(me.says("2", &NearbyMsg::Open { round_id: "round-1".into(), seat: seat(2), draft: draft(1), secret: secret(1) })));
    assert_eq!(t.at[2].seats, Some([Answered, DidNotMatch, Answered, Answered, Answered]));
}

#[test]
fn two_lists_are_caught() {
    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    l.now = WAIT_MS;
    let other = only(&l.hashes, &[1, 2, 3, 4]); // a real lock left out is the only other list a phone would sign
    let all = l.hashes.clone();
    let mut a: Places = Default::default();
    let mut b: Places = Default::default();
    for n in 1..=3 {
        a[usize::from(n) - 1] = l.list(n, &all);
    }
    b[3] = l.list(4, &other);
    assert!(b[3].is_some(), "phone 4 cannot know yet");
    // Phones 1 to 3 signed the first list, so the second can never have three.
    for n in 1..=3 {
        assert_eq!(l.list(n, &other), None);
        assert!(l.at[usize::from(n) - 1].two_lists && l.at[usize::from(n) - 1].fault.is_some());
        assert!(l.signatures(n, &a));
    }
    assert!(!l.signatures(4, &b) && l.at[3].missing == Some(vec![seat(1), seat(2), seat(3), seat(5)]));
    // The first group's signatures are for another list, and phone 4 sees that.
    a[3] = b[3].clone();
    assert!(!l.signatures(4, &a) && l.at[3].fault.is_some());
}

#[test]
fn late_lock_is_refused() {
    let mut t = T::drawing(5);
    (1..=4).for_each(|n| t.lock(n));
    t.coach(CoachEvent::CloseRound);
    assert!(t.coach_at.fault.is_some(), "30 seconds have not passed");
    t.now = WAIT_MS;
    t.coach(CoachEvent::CloseRound);
    assert_eq!(t.at[0].seats, Some([Answered, Answered, Answered, Answered, NoAnswer]));
    t.lock(5);
    assert!(!t.at[4].locked && t.at[4].fault.is_some());
    // A phone that breaks the rule and sends it anyway.
    t.coach(CoachEvent::Got(Device::new(5).says("5", &zero_lock(5))));
    assert!(t.coach_at.fault.is_some() && t.coach_at.locked_count == 4);
    assert_eq!(t.at[0].seats.unwrap()[4], NoAnswer);
}

#[test]
fn late_open_is_labelled() {
    let mut t = T::drawing(5);
    (1..=4).for_each(|n| t.lock(n));
    t.drop(2);
    t.lock(5);
    assert_eq!(t.at[0].seats, Some([Answered, LockedNotOpened, Answered, Answered, Answered]));
    t.back(2);
    for p in &t.at {
        assert_eq!((p.seats, p.answers.len(), p.own), (Some([Answered, OpenedLate, Answered, Answered, Answered]), 5, Own::Fine));
    }
    // The coach's device calls it on time, but this phone was shown the others without it.
    let mut l = opened(Liar::<Real>::new(), &[1, 3, 4, 5]);
    let arrows = arrows(&[2]);
    l.tell(1, NearbyMsg::Opened { round_id: "round-1".into(), arrows: arrows.clone() });
    assert_eq!(l.at[0].seats.unwrap()[1], OpenedLate);
    // And a late one that does not match is caught like any other.
    let mut l = opened(Liar::<Real>::new(), &[1, 3, 4, 5]);
    let mut wrong = arrows;
    wrong.0[0].answer.leave_at = 2.0;
    l.tell(1, NearbyMsg::Opened { round_id: "round-1".into(), arrows: wrong });
    assert_eq!(l.at[0].seats.unwrap()[1], DidNotMatch);
}

#[test]
fn missing_phone_does_not_block_reveal() {
    // One drops after locking, and nobody has to press anything.
    let mut t = T::drawing(5);
    t.lock(1);
    t.drop(1);
    (2..=5).for_each(|n| t.lock(n));
    assert_eq!(t.at[1].seats, Some([LockedNotOpened, Answered, Answered, Answered, Answered]));
    // One drops before locking, and one before signing without a word to the coach's device.
    let mut t = T::drawing(5);
    (2..=4).for_each(|n| t.lock(n));
    t.drop(1);
    t.up[3] = false;
    t.now = WAIT_MS;
    t.coach(CoachEvent::CloseRound);
    assert_eq!(t.at[1].seats, None, "phone 4 may still be signing");
    t.coach(CoachEvent::GoOn);
    assert_eq!(t.at[1].seats, Some([NoAnswer, Answered, Answered, LockedNotOpened, NoAnswer]));
    assert_eq!(t.at[1].missing, None);
}

#[test]
fn with_fewer_than_three_the_player_sees_who_is_missing_and_taps() {
    let mut t = T::drawing(2);
    t.lock(1);
    t.lock(2);
    let arrows = |t: &T| has_arrow(&t.sent.iter().map(|(_, l)| l.clone()).collect::<Vec<_>>());
    assert!(!arrows(&t) && t.at[0].missing == Some(vec![]), "both signed, and two are too few");
    t.phone(1, PhoneEvent::OpenAnyway);
    t.phone(2, PhoneEvent::OpenAnyway);
    assert_eq!(t.at[0].seats, Some([Answered, Answered, NoAnswer, NoAnswer, NoAnswer]));
}

#[test]
fn a_tap_opens_nothing_before_the_list_is_signed() {
    let mut t = T::drawing(5);
    t.lock(1);
    t.phone(1, PhoneEvent::OpenAnyway);
    assert!(t.at[0].fault.is_some() && !t.sent.iter().any(|(_, l)| has_arrow(std::slice::from_ref(l))));
}

#[test]
fn changed_goal_breaks_seal() {
    let open = |goal: &str, salt: String| {
        let mut l = Liar::<Real>::new();
        let seal = protocol::seal_bytes(ROOM, "round-2", &l.round.wording, &goals("ignore"), &secret(99));
        let mut next = round("round-2");
        next.seal_hash = hex(&sha256(&seal));
        l.round = next.clone();
        l.tell(1, NearbyMsg::Round { round: next.clone() });
        l.act(1, PhoneEvent::Lock { draft: draft(1), secret: secret(1) });
        let NearbyMsg::Commit { hash, signature, .. } = read(&l.at[0].send[0]) else { panic!() };
        let hashes = [Some(hash), None, None, None, None];
        l.now = WAIT_MS;
        l.tell(1, NearbyMsg::List { round_id: "round-2".into(), hashes: hashes.clone(), signatures: [Some(signature), None, None, None, None] });
        let coach_open = NearbyMsg::CoachOpen { round_id: "round-2".into(), goals: goals(goal), salt };
        assert_eq!(l.tell(1, coach_open.clone()).goals, Goals::NotOpened, "nothing shows before this phone opened");
        let mut signatures: Places = Default::default();
        for n in 1..=3u8 {
            signatures[usize::from(n) - 1] = Some(sign_list(&Device::new(n.into()), &l.key, &l.keys, &next, &hashes));
        }
        l.tell(1, NearbyMsg::AllSigned { round_id: "round-2".into(), signatures });
        l.tell(1, coach_open).goals.clone()
    };
    assert_eq!(open("ignore", secret(99)), Goals::Opened(goals("ignore")));
    assert_eq!(open("go-around", secret(99)), Goals::Changed);
    assert_eq!(open("ignore", secret(98)), Goals::Changed);
}

#[test]
fn a_seal_or_words_that_differ_between_phones_spoil_the_signatures() {
    for change in
        [|r: &mut protocol::Round| r.seal_hash = "1".repeat(64), |r: &mut protocol::Round| r.wording = "Other words.".into(), |r: &mut protocol::Round| r.scene.players[5].x += 1.0]
    {
        let mut l = Liar::<Real>::new();
        (1..=5).for_each(|n| l.lock(n));
        let all = l.hashes.clone();
        l.list(1, &all);
        let mut other = l.round.clone();
        change(&mut other);
        let mut signatures: Places = Default::default();
        for n in 1..=5u8 {
            let seen = if n == 1 { &l.round } else { &other };
            signatures[usize::from(n) - 1] = Some(sign_list(&Device::new(n.into()), &l.key, &l.keys, seen, &all));
        }
        assert!(!l.signatures(1, &signatures) && l.at[0].fault.is_some());
    }
}

#[test]
fn a_short_secret_is_refused_when_locking_and_when_opening() {
    use base64_like::*;
    let short = nearby::base64url(&[1; 31]);
    let mut l = Liar::<Real>::new();
    assert!(!l.act(1, PhoneEvent::Lock { draft: draft(1), secret: short.clone() }).locked);
    // A phone that breaks the rule locks with one anyway. Its fingerprint is right, and it is still refused.
    for bad in [short, nearby::base64url(&[1; 33]), "A".repeat(43) + "=", BAD_LAST_LETTER.into(), String::new()] {
        let mut l = Liar::<Real>::new();
        (1..=5).for_each(|n| l.lock(n));
        l.hashes[1] = Some(hex(&sha256(&protocol::commit_bytes(ROOM, "round-1", &l.round.wording, seat(2), &Device::new(2).key(), &draft(2), &bad))));
        l.locks[1] = Some(sign_lock(&Device::new(2), &l.key, &l.keys, &l.round, 2, l.hashes[1].as_ref().unwrap()));
        let l = sign_and_open(l, &[1, 3, 4, 5]);
        let mut late = arrows(&[2]);
        late.0[0].secret = bad.clone();
        let mut l = l;
        l.tell(1, NearbyMsg::Opened { round_id: "round-1".into(), arrows: late });
        assert_eq!(l.at[0].seats.unwrap()[1], DidNotMatch, "{bad}");
    }
}
mod base64_like {
    /// 32 bytes, but the last letter carries two bits that belong to nothing.
    pub const BAD_LAST_LETTER: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB";
}

#[test]
fn a_phone_signs_only_a_list_with_its_own_fingerprint() {
    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    l.now = WAIT_MS;
    let all = l.hashes.clone();
    let mut changed = all.clone();
    changed[0] = Some("0".repeat(64));
    assert_eq!(l.list(1, &only(&all, &[2, 3, 4, 5])), None);
    assert_eq!(l.list(1, &changed), None);
    assert!(l.at[0].fault.is_some());
    // An empty text is not "no answer". Both would give the same bytes to sign.
    let mut empty = all.clone();
    empty[4] = Some(String::new());
    assert_eq!(l.list(1, &empty), None);
    assert!(l.list(1, &all).is_some(), "the right list is still signed");
}

#[test]
fn a_phone_waits_out_the_30_seconds_itself() {
    let mut l = Liar::<Real>::new();
    (1..=3).for_each(|n| l.lock(n));
    let cut_short = l.hashes.clone();
    assert_eq!(l.list(1, &cut_short), None);
    l.now = WAIT_MS - 1;
    assert!(l.act(1, PhoneEvent::Clock).send.is_empty());
    l.now = WAIT_MS;
    assert!(matches!(read(&l.act(1, PhoneEvent::Clock).send[0]), NearbyMsg::ListSigned { .. }));
}

#[test]
fn a_round_keeps_its_words_under_the_same_name() {
    let mut l = Liar::<Real>::new();
    let first = l.round.clone();
    let mut other = first.clone();
    other.wording = "Other words.".into();
    assert!(l.tell(1, NearbyMsg::Round { round: other }).fault.is_some());
    assert_eq!(l.at[0].round, Some(first.clone()));
    l.tell(1, NearbyMsg::Round { round: round("round-2") });
    assert!(l.tell(1, NearbyMsg::Round { round: first }).fault.is_some(), "a round that is over never comes back");
    assert_eq!(l.at[0].round.as_ref().unwrap().id, "round-2");
}

#[test]
fn a_second_answer_is_refused() {
    let mut t = T::drawing(5);
    t.lock(1);
    t.phone(1, PhoneEvent::Lock { draft: draft(2), secret: secret(2) });
    assert!(t.at[0].fault.is_some());
    t.coach(CoachEvent::Got(Device::new(1).says("1", &zero_lock(1))));
    assert!(t.coach_at.fault.is_some());
    (2..=5).for_each(|n| t.lock(n));
    assert_eq!(t.at[1].seats, Some([Answered; 5]));
}

#[test]
fn a_room_works_with_empty_seats_and_the_digits_cover_them() {
    let mut t = T::drawing(3);
    assert_eq!((t.at[0].phones_in, t.coach_at.phones_in), (Some(3), 3));
    (1..=3).for_each(|n| t.lock(n));
    assert_eq!(t.at[0].seats, Some([Answered, Answered, Answered, NoAnswer, NoAnswer]));
    let coach = Device::new(100).key();
    let code = |keys: &Places| room_code(&coach, keys, sha256);
    assert_eq!(t.at[0].digits.as_ref(), Some(&code(&keys(3))));
    let moved = [keys(3)[0].clone(), keys(3)[1].clone(), None, keys(3)[2].clone(), None];
    assert!(code(&keys(3)) != code(&keys(4)) && code(&keys(3)) != code(&moved));
    assert!(code(&Default::default()).len() == 6);
}

#[test]
fn nobody_joins_after_the_digits() {
    let mut t = T::drawing(3);
    let late = Device::new(4);
    let join = NearbyMsg::Join { seat_code: "code-4".into(), key_hash: key_hash(4, &late.key()) };
    t.coach(CoachEvent::Got(late.says("4", &join)));
    assert!(t.coach_at.fault.is_some() && t.coach_at.phones_in == 3);
    // A coach's device that lets them in anyway is refused by every phone, and so are other keys.
    let mut l = Liar::<Real>::new();
    let before = l.at[0].digits.clone();
    let mut hashes: Places = std::array::from_fn(|i| Some(key_hash(i as u8 + 1, &Device::new(i as u64 + 1).key())));
    hashes[4] = Some(key_hash(5, &Device::new(50).key()));
    assert!(l.tell(1, NearbyMsg::Joined { key_hashes: hashes }).fault.is_some());
    let mut other = l.keys.clone();
    other[4] = Some(Device::new(50).key());
    assert!(l.tell(1, NearbyMsg::Keys { phone_keys: other }).fault.is_some());
    assert_eq!(l.at[0].digits, before);
    // An answer for an empty seat is refused too.
    let mut hashes = list(&t);
    hashes[4] = Some("0".repeat(64));
    let signatures = [None, None, None, None, Some(sign_lock(&Device::new(5), &Device::new(100), &keys(3), &sealed(), 5, &"0".repeat(64)))];
    let line = Device::new(100).says("coach", &NearbyMsg::List { round_id: "round-1".into(), hashes, signatures });
    t.now = WAIT_MS;
    t.phone(1, PhoneEvent::Got(line));
    assert!(t.at[0].fault.is_some() && t.sent.iter().all(|(_, l)| !matches!(read(l), NearbyMsg::ListSigned { .. })));
}

#[test]
fn a_seat_code_works_once_and_a_dropped_phone_keeps_its_key() {
    let mut t = T::joining(5);
    let thief = Device::new(60);
    t.coach(CoachEvent::Got(thief.says("1", &NearbyMsg::Join { seat_code: "code-1".into(), key_hash: key_hash(1, &thief.key()) })));
    assert!(t.coach_at.fault.is_some());
    t.coach(CoachEvent::CloseJoining);
    let digits = t.at[0].digits.clone();
    t.drop(1);
    t.back(1);
    assert!(digits.is_some() && t.at[0].digits == digits && t.at[0].fault.is_none());
}

#[test]
fn a_fingerprint_of_a_key_holds_for_one_seat_and_no_key_is_used_twice() {
    let coach = Device::new(100);
    let mine = Device::new(1).key();
    let good: Places = keys(5);
    let hashes = |keys: &Places| -> Places { std::array::from_fn(|i| keys[i].as_ref().map(|k| key_hash(i as u8 + 1, k))) };
    let digits = |key_hashes: Places, phone_keys: Places| {
        let mut l = Liar::<Real>::hidden();
        l.tell(1, NearbyMsg::Joined { key_hashes });
        l.tell(1, NearbyMsg::Keys { phone_keys }).digits.clone()
    };
    assert!(digits(hashes(&good), good.clone()).is_some());
    let with = |i: usize, key: &str| {
        let mut keys = good.clone();
        keys[i] = Some(key.into());
        keys
    };
    // Seat 2 repeats what seat 1 sent before any key was shown, then its key.
    let mut copied = hashes(&good);
    copied[1] = copied[0].clone();
    assert_eq!(digits(copied, with(1, &mine)), None);
    // The coach's device gives two seats the same key, with a good fingerprint for each.
    assert_eq!(digits(hashes(&with(2, &Device::new(2).key())), with(2, &Device::new(2).key())), None);
    assert_eq!(digits(hashes(&with(1, &mine)), with(1, &mine)), None);
    assert_eq!(digits(hashes(&with(4, &coach.key())), with(4, &coach.key())), None);
    // The same key in another spelling.
    let spelled = format!("{}=", Device::new(2).key());
    assert_eq!(digits(hashes(&with(2, &spelled)), with(2, &spelled)), None);
    // Another key for this very phone.
    assert_eq!(digits(hashes(&with(0, &Device::new(9).key())), with(0, &Device::new(9).key())), None);
    let one_missing = only(&good, &[1, 2, 3, 4]);
    assert_eq!(digits(hashes(&good), one_missing), None);
}

#[test]
fn nobody_can_lock_before_the_digits_were_compared() {
    let mut t = T::joining(5);
    t.phone(1, PhoneEvent::SameDigits);
    assert!(t.at[0].fault.is_some());
    t.coach(CoachEvent::CloseJoining);
    t.coach(CoachEvent::StartRound { round: round("round-1"), goals: goals("ignore"), salt: secret(99) });
    t.lock(1);
    assert!(!t.at[0].locked && t.at[0].fault.is_some());
}

#[test]
fn nobody_nearby_can_speak_for_the_coach_or_a_seat() {
    let stranger = Device::new(70);
    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    let msg = NearbyMsg::List { round_id: "round-1".into(), hashes: l.hashes.clone(), signatures: l.locks.clone() };
    assert!(l.act(1, PhoneEvent::Got(stranger.says("coach", &msg))).send.is_empty());
    assert!(l.act(1, PhoneEvent::Got(Device::new(2).says("2", &msg))).send.is_empty());
    let mut t = T::drawing(5);
    let commit = zero_lock(2);
    t.coach(CoachEvent::Got(stranger.says("2", &commit)));
    t.coach(CoachEvent::Got(Device::new(1).says("1", &commit)));
    assert_eq!(t.coach_at.locked_count, 0);
}

#[test]
fn lost_messages_are_made_up_for_when_a_phone_comes_back() {
    let mut t = T::drawing(5);
    t.drop(1);
    t.lock(1); // the fingerprint is lost on the way
    t.back(1);
    assert_eq!(t.coach_at.locked_count, 1);
    (2..=5).for_each(|n| t.lock(n));
    assert_eq!(t.at[4].seats, Some([Answered; 5]));
}

#[test]
fn a_reason_leaves_the_phone_only_with_the_arrow() {
    let mut t = T::drawing(5);
    let reason: protocol::Reason = serde_json::from_str(r#"{"word":"kettle","basis":"chose-it"}"#).unwrap();
    t.phone(1, PhoneEvent::Reason(reason.clone()));
    (1..=4).for_each(|n| t.lock(n));
    assert!(!t.sent.iter().any(|(_, l)| l.contains("kettle")));
    t.lock(5);
    assert_eq!(t.coach_at.reasons, [(seat(1), reason.clone())]);
    t.phone(1, PhoneEvent::Reason(reason));
    assert!(t.at[0].fault.is_some());
}

#[test]
fn base64url_has_one_spelling() {
    for n in 0..70u8 {
        let bytes: Vec<u8> = (0..n).map(|i| i.wrapping_mul(37) ^ n).collect();
        assert_eq!(from_base64url(&nearby::base64url(&bytes)), Some(bytes));
    }
    assert_eq!(nearby::base64url(&[255, 239, 190]), "_---"); // checked against another program
    for bad in ["A", "AB", "AA=", "A+AA", "A A"] {
        assert_eq!(from_base64url(bad), None, "{bad}");
    }
}

#[test]
fn a_player_with_no_answer_who_taps_late_sees_the_result() {
    let mut t = T::drawing(2);
    t.lock(1);
    t.now = WAIT_MS;
    t.coach(CoachEvent::CloseRound);
    t.phone(1, PhoneEvent::OpenAnyway);
    assert_eq!((t.at[1].seats, t.at[1].answers.len()), (None, 0), "nothing shows before this player taps");
    t.phone(2, PhoneEvent::OpenAnyway);
    for p in &t.at {
        assert_eq!((p.seats, p.answers.len(), &p.goals), (Some([Answered, NoAnswer, NoAnswer, NoAnswer, NoAnswer]), 1, &Goals::Opened(goals("ignore"))));
    }
}
#[test]
fn a_phone_with_no_answer_that_signs_after_the_reveal_sees_it_too() {
    let mut t = T::drawing(5);
    (1..=4).for_each(|n| t.lock(n));
    t.up[4] = false; // it misses the list, and the coach's device does not know
    t.now = WAIT_MS;
    t.coach(CoachEvent::CloseRound);
    t.coach(CoachEvent::GoOn);
    assert!(t.at[0].seats.is_some());
    // Its clock runs behind, so it signs only after everything was shown.
    t.now = WAIT_MS - 1;
    t.back(5);
    assert_eq!(t.at[4].seats, None);
    t.now = WAIT_MS;
    t.phone(5, PhoneEvent::Clock);
    assert_eq!((t.at[4].seats, t.at[4].answers.len()), (Some([Answered, Answered, Answered, Answered, NoAnswer]), 4));
}

fn warned(p: &nearby::PhoneState, part: &str) -> bool {
    p.warnings.iter().any(|w| w.text.contains(part))
}
#[test]
fn a_left_out_answer_stays_on_the_screen() {
    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    l.now = WAIT_MS;
    let all = l.hashes.clone();
    l.list(1, &only(&all, &[2, 3, 4, 5]));
    let left_out = |l: &Liar<Real>| warned(&l.at[0], "does not have your answer");
    assert!(left_out(&l));
    l.tell(1, NearbyMsg::Round { round: l.round.clone() });
    l.act(1, PhoneEvent::Clock);
    l.act(1, PhoneEvent::Connected);
    l.signatures(1, &Default::default());
    assert!(left_out(&l) && l.at[0].locked);
    // The right list came after all, so the answer counts and nothing is wrong.
    let mut right = Liar::<Real>::new();
    (1..=5).for_each(|n| right.lock(n));
    right.now = WAIT_MS;
    right.list(1, &only(&all, &[2, 3, 4, 5]));
    assert!(right.list(1, &all).is_some() && right.at[0].warnings.is_empty());
    // A new round does not wipe it.
    l.tell(1, NearbyMsg::Round { round: round("round-2") });
    assert!(left_out(&l) && l.at[0].warnings.iter().any(|w| w.round.as_deref() == Some("round-1")));
}
#[test]
fn a_lock_that_was_lost_on_the_way_and_came_too_late_stays_on_the_screen() {
    let mut t = T::drawing(5);
    (2..=5).for_each(|n| t.lock(n));
    t.drop(1);
    t.lock(1);
    t.now = WAIT_MS;
    t.coach(CoachEvent::CloseRound);
    t.back(1);
    assert!(t.at[0].locked && warned(&t.at[0], "does not have your answer"));
    t.phone(1, PhoneEvent::Clock);
    t.coach(CoachEvent::GoOn);
    assert!(warned(&t.at[0], "does not have your answer"));
    assert!(t.at[1..].iter().all(|p| p.warnings.is_empty()), "nobody else did anything wrong");
}
#[test]
fn someone_in_the_middle_stays_on_the_screen() {
    let mut l = Liar::<Real>::hidden();
    let hashes: Places = std::array::from_fn(|i| Some(key_hash(i as u8 + 1, &Device::new(i as u64 + 1).key())));
    l.tell(1, NearbyMsg::Joined { key_hashes: hashes.clone() });
    let mut other = keys(5);
    other[4] = Some(Device::new(50).key());
    l.tell(1, NearbyMsg::Keys { phone_keys: other });
    let middle = |l: &Liar<Real>| warned(&l.at[0], "in the middle");
    assert!(middle(&l));
    l.act(1, PhoneEvent::Got("nobody signed this".into()));
    l.act(1, PhoneEvent::Got(Device::new(70).says("coach", &NearbyMsg::Keys { phone_keys: keys(5) })));
    assert!(middle(&l) && l.at[0].fault.is_some(), "a message nobody signed clears nothing");
    l.tell(1, NearbyMsg::Joined { key_hashes: hashes });
    l.tell(1, NearbyMsg::Keys { phone_keys: keys(5) });
    l.tell(1, NearbyMsg::Round { round: l.round.clone() });
    assert!(middle(&l), "right keys later do not take it back");
}
#[test]
fn a_new_round_over_a_locked_answer_stays_on_the_screen() {
    let mut l = Liar::<Real>::new();
    l.lock(1);
    l.tell(1, NearbyMsg::Round { round: round("round-2") });
    l.act(1, PhoneEvent::Clock);
    assert!(warned(&l.at[0], "before your locked answer was opened"));
    // After an ordinary round there is nothing to say.
    let mut l = opened(Liar::<Real>::new(), &[1, 2, 3, 4, 5]);
    l.tell(1, NearbyMsg::Round { round: round("round-2") });
    assert!(l.at[0].warnings.is_empty());
}
#[test]
fn a_phone_that_has_not_signed_yet_blames_nobody() {
    // The coach went on without phone 5, whose clock runs behind. Nothing is wrong with the signatures.
    let mut l = Liar::<Real>::new();
    (1..=4).for_each(|n| l.lock(n));
    let hashes = l.hashes.clone();
    assert_eq!(l.list(5, &hashes), None);
    let signatures: Places = std::array::from_fn(|i| (i < 4).then(|| sign_list(&Device::new(i as u64 + 1), &l.key, &l.keys, &l.round, &hashes)));
    l.signatures(5, &signatures);
    assert!(l.at[4].warnings.is_empty());
}

#[test]
fn a_player_who_left_before_joining_closed_does_not_block_the_digits() {
    let mut t = T::joining(5);
    t.drop(4);
    assert_eq!((t.coach_at.phones_in, t.coach_at.missing.clone()), (4, vec![seat(4)]), "the coach sees who left");
    t.coach(CoachEvent::CloseJoining);
    assert!(t.coach_at.digits.is_some() && t.coach_at.phones_in == 4 && t.coach_at.missing.is_empty());
    for n in [0, 1, 2, 4] {
        assert_eq!((&t.at[n].digits, t.at[n].phones_in), (&t.coach_at.digits, Some(4)));
    }
    // It comes back too late. Its own screen says so, and the room goes on.
    t.back(4);
    assert!(warned(&t.at[3], "left this phone out") && t.coach_at.fault.is_some() && t.at[3].digits.is_none());
    // One that left and came back in time is in.
    let mut t = T::joining(5);
    t.drop(4);
    t.back(4);
    assert_eq!((t.coach_at.phones_in, t.coach_at.missing.len()), (5, 0));
    t.coach(CoachEvent::CloseJoining);
    assert!(t.at.iter().all(|p| p.digits.is_some()));
}
#[test]
fn the_coach_sees_who_has_not_shown_a_key() {
    let mut t = T::joining(5);
    t.up[3] = false; // it is gone, and the coach's device does not know
    t.coach(CoachEvent::CloseJoining);
    assert_eq!((t.coach_at.digits.clone(), t.coach_at.missing.clone()), (None, vec![seat(4)]));
    t.coach(CoachEvent::GoOn);
    assert!(t.coach_at.fault.as_ref().is_some_and(|f| f.contains("new room")) && t.coach_at.missing == [seat(4)]);
    t.back(4);
    assert!(t.coach_at.missing.is_empty() && t.at.iter().all(|p| p.digits.is_some() && p.digits == t.coach_at.digits));
}

#[test]
fn a_place_has_a_fingerprint_and_a_signature_or_neither() {
    for half in [|h: &mut Places, _: &mut Places| h[3] = None, |_: &mut Places, s: &mut Places| s[3] = None] {
        let mut l = Liar::<Real>::new();
        (1..=5).for_each(|n| l.lock(n));
        l.now = WAIT_MS;
        let (mut hashes, mut signatures) = (l.hashes.clone(), l.locks.clone());
        half(&mut hashes, &mut signatures);
        assert_eq!(l.list_with(1, &hashes, &signatures), None);
        assert!(warned(&l.at[0], "did not sign") && l.act(1, PhoneEvent::Clock).send.is_empty());
    }
}

/// A real system may give another signature each time it signs the same bytes. This one counts how often it signs a lock.
struct Counting(Device, std::rc::Rc<std::cell::Cell<u32>>);
impl nearby::Tools for Counting {
    fn sha256(&self, bytes: &[u8]) -> [u8; 32] {
        sha256(bytes)
    }
    fn sign(&self, bytes: &[u8]) -> [u8; 64] {
        if bytes[4..].starts_with(b"duck-lock-") {
            self.1.set(self.1.get() + 1);
        }
        self.0.sign(bytes)
    }
    fn verify(&self, key: &[u8; 65], bytes: &[u8], signature: &[u8; 64]) -> bool {
        self.0.verify(key, bytes, signature)
    }
}
#[test]
fn a_phone_signs_one_lock_and_sends_the_same_one_after_a_drop() {
    let coach = Device::new(100);
    let me = Device::new(1);
    let count = std::rc::Rc::new(std::cell::Cell::new(0));
    let mut phone = nearby::Phone::new(invite(1, &coach), &me.raw(), Counting(me.clone(), count.clone())).unwrap();
    let mut tell = |event| phone.apply(0, event);
    let got = |msg: NearbyMsg| PhoneEvent::Got(coach.says("coach", &msg));
    let key_hashes: Places = std::array::from_fn(|i| keys(5)[i].as_ref().map(|k| key_hash(i as u8 + 1, k)));
    tell(got(NearbyMsg::Joined { key_hashes }));
    tell(got(NearbyMsg::Keys { phone_keys: keys(5) }));
    tell(PhoneEvent::SameDigits);
    tell(got(NearbyMsg::Round { round: sealed() }));
    let first = read(&tell(PhoneEvent::Lock { draft: draft(1), secret: secret(1) }).send[0]);
    assert!(matches!(first, NearbyMsg::Commit { .. }));
    for _ in 0..2 {
        tell(PhoneEvent::Connected);
        assert_eq!(read(&tell(got(NearbyMsg::Round { round: sealed() })).send[0]), first);
        assert!(tell(PhoneEvent::Lock { draft: draft(2), secret: secret(2) }).send.is_empty());
    }
    assert_eq!(count.get(), 1);
}

#[test]
fn a_lock_with_a_bad_signature_never_reaches_the_list() {
    let mut t = T::drawing(5);
    let NearbyMsg::Commit { round_id, seat: two, hash, .. } = zero_lock(2) else { panic!() };
    let bad = NearbyMsg::Commit { round_id, seat: two, hash, signature: lock_of(3, &"0".repeat(64)) };
    t.coach(CoachEvent::Got(Device::new(2).says("2", &bad)));
    assert!(t.coach_at.fault.is_some() && t.coach_at.locked_count == 0);
    (1..=5).for_each(|n| t.lock(n));
    assert_eq!(t.at[0].seats, Some([Answered; 5]), "the right one still counts, and nobody is held up");
}

#[test]
fn a_new_round_does_not_wipe_the_open_one() {
    let next = |id: &str| CoachEvent::StartRound { round: round(id), goals: goals("ignore"), salt: secret(98) };
    let refused = |t: &T| {
        assert!(t.coach_at.fault.as_ref().is_some_and(|f| f.contains("still open")), "{:?}", t.coach_at.fault);
        assert!(t.at.iter().all(|p| p.round.as_ref().is_some_and(|r| r.id == "round-1") && p.warnings.is_empty()), "no phone was told of another round");
    };
    let mut t = T::drawing(5);
    t.lock(1);
    t.coach(next("round-2"));
    refused(&t);
    assert_eq!(t.coach_at.locked_count, 1, "the lock is still there");
    // Closed, but the arrows are not shown yet: phone 5 may still be signing.
    (2..=4).for_each(|n| t.lock(n));
    t.up[4] = false;
    t.now = WAIT_MS;
    t.coach(CoachEvent::CloseRound);
    t.coach(next("round-2"));
    refused(&t);
    t.coach(CoachEvent::GoOn);
    assert_eq!(t.at[0].seats, Some([Answered, Answered, Answered, Answered, NoAnswer]), "the round ended as it should");
    t.coach(next("round-2"));
    assert!(t.coach_at.fault.is_none() && t.at[0].round.as_ref().is_some_and(|r| r.id == "round-2") && t.at[0].warnings.is_empty());
}
#[test]
fn a_round_that_everyone_left_does_not_hold_up_the_next() {
    let mut t = T::drawing(5);
    (1..=5).for_each(|n| t.drop(n));
    t.now = WAIT_MS;
    t.coach(CoachEvent::CloseRound);
    t.coach(CoachEvent::GoOn);
    t.coach(CoachEvent::StartRound { round: round("round-2"), goals: goals("ignore"), salt: secret(98) });
    assert_eq!(t.coach_at.fault, None);
}

/// Seats 1 and 2 signed and are asked to tap. Seats 3 to 5 locked and dropped before the list came.
fn two_signed() -> T {
    let mut t = T::drawing(5);
    (3..=5).for_each(|n| t.lock(n));
    (3..=5).for_each(|n| t.drop(n));
    (1..=2).for_each(|n| t.lock(n));
    for p in &t.at[..2] {
        assert_eq!((p.seats, p.missing.clone()), (None, Some(vec![seat(3), seat(4), seat(5)])));
    }
    t
}
#[test]
fn a_third_signature_that_comes_late_opens_every_phone() {
    let mut t = two_signed();
    t.back(3);
    for p in &t.at[..3] {
        assert_eq!((p.seats, p.missing.clone()), (Some([Answered, Answered, Answered, LockedNotOpened, LockedNotOpened]), None), "nobody has to tap");
    }
    // One that comes after everything was shown counts too.
    let mut t = two_signed();
    t.coach(CoachEvent::GoOn);
    t.back(3);
    assert!(t.at[..3].iter().all(|p| p.missing.is_none() && p.answers.len() == 3), "{:?}", t.at[0].seats);
}
#[test]
fn a_signature_sent_again_goes_only_to_its_own_phone() {
    let mut t = two_signed();
    t.back(3);
    let before = t.sent.iter().filter(|(n, _)| *n != 3).count();
    t.drop(3);
    t.back(3);
    assert_eq!(t.sent.iter().filter(|(n, _)| *n != 3).count(), before, "the others are not made to send their arrows again");
}
#[test]
fn a_late_signature_for_another_list_is_not_passed_on() {
    let mut t = two_signed();
    let mut other = list(&t);
    other[4] = None;
    let old = round("round-0");
    for (seen, hashes) in [(&sealed(), &other), (&old, &list(&t))] {
        let signature = sign_list(&Device::new(3), &Device::new(100), &keys(5), seen, hashes);
        t.coach(CoachEvent::Got(Device::new(3).says("3", &NearbyMsg::ListSigned { round_id: "round-1".into(), seat: seat(3), signature })));
        assert!(t.coach_at.fault.as_ref().is_some_and(|f| f.contains("signed something else")));
        assert!(t.at[..2].iter().all(|p| p.missing.as_ref().is_some_and(|m| m.len() == 3) && p.warnings.is_empty()));
    }
    t.back(3);
    assert!(t.at[0].seats.is_some(), "its right one still counts");
}

fn bad_hash(draft: &protocol::Draft) -> String {
    hex(&sha256(&protocol::commit_bytes(ROOM, "round-1", &sealed().wording, seat(2), &Device::new(2).key(), draft, &secret(2))))
}
/// A phone that breaks the rules locks this arrow in seat 2. Its fingerprint is right. Everyone else locks too.
fn commit_by_a_bad_phone(draft: &protocol::Draft) -> T {
    let mut t = T::drawing(5);
    t.up[1] = false;
    let hash = bad_hash(draft);
    t.coach(CoachEvent::Got(Device::new(2).says("2", &NearbyMsg::Commit { round_id: "round-1".into(), seat: seat(2), signature: lock_of(2, &hash), hash })));
    [1, 3, 4, 5].into_iter().for_each(|n| t.lock(n));
    t
}
/// The same phone also signs and opens as it should.
fn locked_by_a_bad_phone(draft: protocol::Draft) -> T {
    let mut t = commit_by_a_bad_phone(&draft);
    let me = Device::new(2);
    let id = || "round-1".to_string();
    let mut hashes = list(&t);
    hashes[1] = Some(bad_hash(&draft));
    let signature = sign_list(&me, &Device::new(100), &keys(5), &sealed(), &hashes);
    t.coach(CoachEvent::Got(me.says("2", &NearbyMsg::ListSigned { round_id: id(), seat: seat(2), signature })));
    t.coach(CoachEvent::Got(me.says("2", &NearbyMsg::Open { round_id: id(), seat: seat(2), draft, secret: secret(2) })));
    t
}
/// Each arrow, and part of what the screens should say about it.
/// The last ones are about where this player stands. In the example round seats 1 to 5 are at
/// (2, 2) to (2, 10), all on level 0.
fn bad_arrows(n: u8) -> Vec<(protocol::Draft, &'static str)> {
    let with = |change: fn(&mut protocol::Draft)| {
        let mut d = draft(n);
        change(&mut d);
        d
    };
    vec![
        (with(|d| d.path[1].x = 702.0), "that far"), // the 700 metres Stephen found
        (with(|d| d.leave_at = 18.9), "that far"),
        (with(|d| d.leave_at = 19.5), "not a drawing"), // after the round is over
        (with(|d| d.path.truncate(1)), "too short"),
        (with(|d| d.path = d.path.iter().cycle().take(40).cloned().collect()), "loops"),
        (with(|d| d.path[0].y = 6.0), "own dot"),                                         // where seat 3 stands
        (with(|d| d.path[0].y = if d.path[0].y == 2.0 { 10.0 } else { 2.0 }), "own dot"), // seat 1, the first in the round, or seat 5
        (with(|d| d.path[0].x += 0.002), "own dot"),                                      // twice what a rounded number may be off
        (with(|d| stay(d, 0.5, 0)), "own dot"),
        (with(|d| stay(d, 0.0, 1)), "same level"),
    ]
}
/// Stays put, this far from the dot and on this level.
fn stay(d: &mut protocol::Draft, off: f64, level: i8) {
    d.path.truncate(1);
    d.path[0].x += off;
    (d.leave_at, d.hold, d.end_level) = (0.0, true, level);
}
#[test]
fn an_arrow_nobody_could_run_is_refused_on_every_screen() {
    for (bad, why) in bad_arrows(2) {
        let t = locked_by_a_bad_phone(bad);
        for n in [0, 2, 3, 4] {
            let p = &t.at[n];
            assert_eq!(p.answers.iter().map(|a| u8::from(a.seat)).collect::<Vec<_>>(), [1, 3, 4, 5], "{why}: it does not count as an answer");
            assert!(p.refused.len() == 1 && p.refused[0].seat == seat(2) && p.refused[0].why.contains(why), "{why}: {:?}", p.refused);
            assert_eq!(p.seats, Some([Answered, Refused, Answered, Answered, Answered]), "it matched, so nobody is told that it was changed");
        }
        assert_eq!(t.coach_at.seats, t.at[0].seats);
        assert_eq!((&t.coach_at.answers, &t.coach_at.refused), (&t.at[0].answers, &t.at[0].refused));
    }
}
#[test]
fn a_refused_arrow_that_comes_late_is_refused_and_not_late() {
    let (bad, _) = bad_arrows(2).remove(0);
    let mut t = commit_by_a_bad_phone(&bad);
    t.coach(CoachEvent::GoOn); // seat 2 signs nothing, so the others are shown without it
    t.coach(CoachEvent::GoOn);
    assert_eq!(t.at[0].seats, Some([Answered, LockedNotOpened, Answered, Answered, Answered]));
    t.coach(CoachEvent::Got(Device::new(2).says("2", &NearbyMsg::Open { round_id: "round-1".into(), seat: seat(2), draft: bad, secret: secret(2) })));
    for seats in [t.at[0].seats, t.at[4].seats, t.coach_at.seats] {
        assert_eq!(seats, Some([Answered, Refused, Answered, Answered, Answered]));
    }
    assert_eq!((t.at[0].refused.len(), t.at[0].answers.len()), (1, 4));
}
#[test]
fn an_arrow_the_others_would_refuse_is_never_locked() {
    for (bad, why) in bad_arrows(1) {
        let mut t = T::drawing(5);
        t.phone(1, PhoneEvent::Lock { draft: bad, secret: secret(1) });
        assert!(!t.at[0].locked && t.at[0].fault.as_ref().is_some_and(|f| f.contains(why)), "{why}: {:?}", t.at[0].fault);
        t.lock(1);
        assert!(t.at[0].locked, "the player draws again");
    }
    // A player who sprints all the way just gets there: 21 metres in 3.5 seconds.
    let mut t = T::drawing(5);
    let mut sprint = draft(1);
    sprint.leave_at = 15.5;
    t.phone(1, PhoneEvent::Lock { draft: sprint, secret: secret(1) });
    assert!(t.at[0].locked, "{:?}", t.at[0].fault);
    // Staying on your dot is a real answer.
    let mut t = T::drawing(3);
    let mut put = draft(1);
    stay(&mut put, 0.0, 0);
    t.phone(1, PhoneEvent::Lock { draft: put, secret: secret(1) });
    // So is a start that is off by a rounded number, and an arrow that ends on another level.
    let mut up = draft(2);
    up.path[0].x += 0.0005;
    up.end_level = 1;
    t.phone(2, PhoneEvent::Lock { draft: up, secret: secret(2) });
    t.lock(3);
    assert_eq!((t.at[1].answers.len(), t.at[1].refused.len()), (3, 0), "{:?} {:?}", t.at[0].fault, t.at[1].fault);
}

#[test]
fn a_lock_that_is_not_a_fingerprint_does_not_stop_the_round() {
    for bad in [String::new(), "0".repeat(63), "0".repeat(65), "A".repeat(64), "g".repeat(64), "é".repeat(32)] {
        let mut t = T::drawing(5);
        t.up[1] = false; // seat 2 is a phone that breaks the rules, and signs its lock as it should
        t.coach(CoachEvent::Got(Device::new(2).says("2", &NearbyMsg::Commit { round_id: "round-1".into(), seat: seat(2), signature: lock_of(2, &bad), hash: bad.clone() })));
        assert!(t.coach_at.fault.as_ref().is_some_and(|f| f.contains("was not a fingerprint")) && t.coach_at.locked_count == 0, "{bad}: {:?}", t.coach_at.fault);
        [1, 3, 4, 5].into_iter().for_each(|n| t.lock(n));
        t.now = WAIT_MS;
        t.coach(CoachEvent::CloseRound);
        t.coach(CoachEvent::GoOn);
        assert_eq!(t.at[0].seats, Some([Answered, NoAnswer, Answered, Answered, Answered]), "{bad}: the others go on");
        assert!(t.at[0].warnings.is_empty());
    }
    // It did not use up the seat's one lock.
    let mut t = T::drawing(5);
    t.coach(CoachEvent::Got(Device::new(2).says("2", &NearbyMsg::Commit { round_id: "round-1".into(), seat: seat(2), signature: lock_of(2, "x"), hash: "x".into() })));
    (1..=5).for_each(|n| t.lock(n));
    assert_eq!(t.at[0].seats, Some([Answered; 5]));
}

/// The list of who is in, with these five keys.
fn joined(of: &Places) -> NearbyMsg {
    NearbyMsg::Joined { key_hashes: std::array::from_fn(|i| of[i].as_ref().map(|k| key_hash(i as u8 + 1, k))) }
}
fn is_signed(line: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(line).unwrap().get("signature").is_some()
}
#[test]
fn nothing_signed_and_no_key_leaves_a_phone_before_the_list_of_who_is_in() {
    let mut l = Liar::<Real>::hidden();
    let id = || "round-1".to_string();
    let none: Places = Default::default();
    let mut without_me = keys(5);
    without_me[0] = None;
    let mut mine_in_seat_2 = without_me.clone();
    mine_in_seat_2[1] = keys(5)[0].clone();
    let early = [
        NearbyMsg::Keys { phone_keys: keys(5) },
        NearbyMsg::Round { round: round("round-1") },
        NearbyMsg::List { round_id: id(), hashes: none.clone(), signatures: none.clone() },
        NearbyMsg::AllSigned { round_id: id(), signatures: none.clone() },
        NearbyMsg::Opened { round_id: id(), arrows: arrows(&[2]) },
        NearbyMsg::CoachOpen { round_id: id(), goals: goals("ignore"), salt: secret(99) },
        joined(&none),
        joined(&without_me),
        joined(&mine_in_seat_2),
        NearbyMsg::Joined { key_hashes: std::array::from_fn(|_| Some("0".repeat(64))) },
    ];
    let reason = || serde_json::from_str(r#"{"word":"kettle","basis":"chose-it"}"#).unwrap();
    let mut sent = vec![];
    for _ in 0..2 {
        // The second time round is after a drop.
        for event in [PhoneEvent::Connected, PhoneEvent::Connected, PhoneEvent::SameDigits, PhoneEvent::Reason(reason()), PhoneEvent::OpenAnyway, PhoneEvent::Clock] {
            sent.extend(l.act(1, event).send.clone());
        }
        sent.extend(l.act(1, PhoneEvent::Lock { draft: draft(1), secret: secret(1) }).send.clone());
        for msg in &early {
            sent.extend(l.tell(1, msg.clone()).send.clone());
        }
        // The right list, but from a stranger, and from nobody.
        let right = joined(&keys(5));
        sent.extend(l.act(1, PhoneEvent::Got(Device::new(70).says("coach", &right))).send.clone());
        let bare = serde_json::json!({ "msg": protocol::encode_nearby_msg(&right) }).to_string();
        sent.extend(l.act(1, PhoneEvent::Got(bare)).send.clone());
    }
    let mine = Device::new(1).key();
    assert_eq!(sent.len(), 4, "only what it says when the line comes up");
    for line in &sent {
        assert!(matches!(read(line), NearbyMsg::Join { .. }) && !is_signed(line) && !line.contains(&mine), "{line}");
    }
    // Then the right one, and the key comes out, signed.
    let line = l.tell(1, joined(&keys(5))).send.clone();
    assert!(line.len() == 1 && is_signed(&line[0]) && read(&line[0]) == NearbyMsg::Key { seat: seat(1), phone_key: mine });
    // A join after that is still without one.
    assert!(!is_signed(&l.act(1, PhoneEvent::Connected).send[0]));
}
#[test]
fn a_phone_takes_one_list_of_who_is_in() {
    let mut l = Liar::<Real>::hidden();
    assert_eq!(l.tell(1, joined(&keys(5))).send.len(), 1, "now she has seen key 1");
    // Every seat but this one is new, or one is new, or one is gone.
    let mut others: Vec<Places> = vec![std::array::from_fn(|i| Some(Device::new(if i == 0 { 1 } else { 200 + i as u64 }).key())); 1];
    others.extend([keys(5), keys(4)]);
    others[1][4] = Some(Device::new(50).key());
    for other in others {
        let state = l.tell(1, joined(&other));
        assert!(state.send.is_empty() && warned(state, "changed who is in the room"));
        assert!(l.tell(1, NearbyMsg::Keys { phone_keys: other }).digits.is_none(), "keys for the second list do not fit the first");
    }
    l.act(1, PhoneEvent::Connected);
    assert_eq!(l.tell(1, joined(&keys(5))).send.len(), 1, "the same list again is only a drop");
    assert!(l.tell(1, NearbyMsg::Keys { phone_keys: keys(5) }).digits.is_some());
    assert!(warned(&l.at[0], "changed who is in the room"), "it stays on the screen");
}

/// What phone n said first. Anyone near could have heard it.
fn heard_join(t: &T, n: u8) -> String {
    t.sent.iter().find(|(from, l)| *from == n && matches!(read(l), NearbyMsg::Join { .. })).unwrap().1.clone()
}
#[test]
fn a_copied_join_cannot_act_for_the_seat_and_the_real_phone_gets_back_in() {
    let mut t = T::drawing(5);
    let copy = heard_join(&t, 2);
    let digits = t.at[0].digits.clone();
    t.drop(2);
    t.coach(CoachEvent::Got(copy.clone()));
    let thief = Device::new(60);
    let signature = lock_of(2, &"0".repeat(64));
    let tries = [
        NearbyMsg::Key { seat: seat(2), phone_key: thief.key() },
        NearbyMsg::Key { seat: seat(2), phone_key: Device::new(2).key() },
        zero_lock(2),
        NearbyMsg::ListSigned { round_id: "round-1".into(), seat: seat(2), signature },
        NearbyMsg::Open { round_id: "round-1".into(), seat: seat(2), draft: draft(2), secret: secret(2) },
        NearbyMsg::Join { seat_code: "code-2".into(), key_hash: key_hash(2, &thief.key()) },
    ];
    for msg in &tries {
        let bare = serde_json::json!({ "msg": protocol::encode_nearby_msg(msg) }).to_string();
        for line in [thief.says("2", msg), bare] {
            t.coach(CoachEvent::Got(line));
            assert!(t.coach_at.fault.is_some() && t.coach_at.locked_count == 0, "{msg:?}");
        }
    }
    t.back(2);
    (1..=5).for_each(|n| t.lock(n));
    assert!(t.at.iter().all(|p| p.seats == Some([Answered; 5]) && p.digits == digits && p.warnings.is_empty()));

    // After the seat locked. It looks present, so the coach has to go on without it. Then the real one comes back.
    let mut t = T::drawing(5);
    let copy = heard_join(&t, 2);
    t.lock(2);
    t.drop(2);
    t.coach(CoachEvent::Got(copy));
    [1, 3, 4, 5].into_iter().for_each(|n| t.lock(n));
    assert_eq!(t.coach_at.seats, None, "she waits for a seat that is not there");
    t.coach(CoachEvent::GoOn);
    t.coach(CoachEvent::GoOn);
    assert_eq!(t.at[0].seats, Some([Answered, LockedNotOpened, Answered, Answered, Answered]));
    t.back(2);
    assert_eq!(t.at[0].seats, Some([Answered, OpenedLate, Answered, Answered, Answered]));

    // Before joining closed. The coach sees whose key is missing, and nobody gets digits without the real phone.
    let mut t = T::joining(5);
    let copy = heard_join(&t, 2);
    t.drop(2);
    t.coach(CoachEvent::Got(copy));
    t.coach(CoachEvent::CloseJoining);
    assert_eq!((t.coach_at.digits.clone(), t.coach_at.missing.clone()), (None, vec![seat(2)]));
    t.back(2);
    assert!(t.at.iter().all(|p| p.digits.is_some() && p.digits == t.coach_at.digits));
}
#[test]
fn a_key_must_be_signed_with_itself_and_fit_its_join() {
    let mut t = T::joining(5);
    t.up[1] = false; // seat 2 is played by hand
    t.coach(CoachEvent::CloseJoining);
    let (me, other) = (Device::new(2), Device::new(60));
    let key = |k: &Device| NearbyMsg::Key { seat: seat(2), phone_key: k.key() };
    let bare = serde_json::json!({ "msg": protocol::encode_nearby_msg(&key(&me)) }).to_string();
    for bad in [bare, other.says("2", &key(&me)), me.says("3", &key(&me)), other.says("2", &key(&other)), me.says("2", &key(&other))] {
        t.coach(CoachEvent::Got(bad.clone()));
        assert!(t.coach_at.fault.as_ref().is_some_and(|f| f.contains("does not fit")) && t.coach_at.digits.is_none(), "{bad}");
    }
    t.coach(CoachEvent::Got(me.says("2", &key(&me))));
    assert!(t.coach_at.fault.is_none() && t.coach_at.digits.is_some() && t.at[0].digits == t.coach_at.digits);
}

// Pieces the tests above share.
/// What this seat would sign for this fingerprint, in the coach's round.
#[test]
fn the_coach_says_who_a_message_is_from() {
    let mut t = T::joining(2);
    let from = |t: &mut T, line: String| t.coach.apply(0, CoachEvent::Got(line)).sender;
    let join = heard_join(&t, 1);
    assert_eq!(from(&mut t, join.clone()), Some(Sender::Joined(seat(1))));
    t.coach(CoachEvent::CloseJoining);
    assert_eq!(t.coach.apply(0, CoachEvent::GoOn).sender, None, "no message, so no sender");
    let key = t.sent.iter().find(|(n, l)| *n == 1 && matches!(read(l), NearbyMsg::Key { .. })).unwrap().1.clone();
    assert_eq!(from(&mut t, key), Some(Sender::Signed(seat(1))));
    t.coach(CoachEvent::StartRound { round: round("round-1"), goals: goals("ignore"), salt: secret(99) });
    let reason = |signer: u64| {
        let msg = json!({ "type": "reason", "roundId": "another round", "seat": 1, "reason": { "word": "kettle", "basis": "chose-it" } });
        Device::new(signer).says("1", &serde_json::from_value(msg).unwrap())
    };
    assert_eq!(from(&mut t, reason(1)), Some(Sender::Signed(seat(1))), "refused, but seat 1 did send it");
    assert_eq!(from(&mut t, reason(2)), None, "signed by another phone");
    assert_eq!(from(&mut t, join.replace("code-1", "code-9")), None, "not a code of this room");
    let other = NearbyMsg::Join { seat_code: "code-1".into(), key_hash: key_hash(1, &Device::new(9).key()) };
    assert_eq!(from(&mut t, json!({ "msg": protocol::encode_nearby_msg(&other) }).to_string()), None, "the code was used by another key");
}

fn lock_of(n: u8, hash: &str) -> String {
    sign_lock(&Device::new(n.into()), &Device::new(100), &keys(5), &sealed(), n, hash)
}
fn zero_lock(n: u8) -> NearbyMsg {
    let hash = "0".repeat(64);
    NearbyMsg::Commit { round_id: "round-1".into(), seat: seat(n), signature: lock_of(n, &hash), hash }
}
fn keys(count: u8) -> Places {
    std::array::from_fn(|i| (i < count.into()).then(|| Device::new(i as u64 + 1).key()))
}
/// The round as the honest coach's device sent it.
fn sealed() -> protocol::Round {
    let mut r = round("round-1");
    r.seal_hash = hex(&sha256(&protocol::seal_bytes(ROOM, "round-1", &r.wording, &goals("ignore"), &secret(99))));
    r
}
/// The fingerprints the coach's device has, read from what the phones sent it.
fn list(t: &T) -> Places {
    let mut out: Places = Default::default();
    for (_, line) in &t.sent {
        if let NearbyMsg::Commit { seat, hash, .. } = read(line) {
            out[usize::from(u8::from(seat)) - 1].get_or_insert(hash);
        }
    }
    out
}
fn arrows(of: &[u8]) -> protocol::Five<protocol::OpenedArrow> {
    protocol::Five(of.iter().map(|&n| arrow(n)).collect())
}
fn arrow(n: u8) -> protocol::OpenedArrow {
    let d = draft(n);
    let answer = protocol::Answer {
        path: d.path,
        leave_at: d.leave_at,
        stamp: d.stamp,
        end_level: d.end_level,
        stroke_ms: d.stroke_ms,
        hold: d.hold,
        seat: seat(n),
        round_id: "round-1".into(),
    };
    protocol::OpenedArrow { answer, secret: secret(n), late: false }
}
/// Everyone locks and signs, and phone 1 is shown the arrows of these seats.
fn opened(mut l: Liar<Real>, of: &[u8]) -> Liar<Real> {
    (1..=5).for_each(|n| l.lock(n));
    sign_and_open(l, of)
}
fn sign_and_open(mut l: Liar<Real>, of: &[u8]) -> Liar<Real> {
    let all = l.hashes.clone();
    l.list(1, &all).expect("phone 1 signs");
    let signatures: Places = std::array::from_fn(|i| Some(sign_list(&Device::new(i as u64 + 1), &l.key, &l.keys, &l.round, &all)));
    assert!(l.signatures(1, &signatures));
    l.tell(1, NearbyMsg::Opened { round_id: "round-1".into(), arrows: arrows(of) });
    l
}
