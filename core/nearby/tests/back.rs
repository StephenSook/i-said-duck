//! A phone whose app was closed: what it still has, what it sends again, and which texts it does not come back from.
mod common;
use common::*;
use nearby::{Goals, Invite, Own, Phone, PhoneEvent, PhoneState, Saved, Tools, Unusable, WAIT_MS};
use protocol::{Answer, Five, NearbyMsg, OpenedArrow, SeatState::Answered};
use std::{cell::RefCell, rc::Rc};

/// Writes down everything it signs. A real system may give another signature each time, so the bytes are what counts.
#[derive(Clone)]
struct Writing(Device, Rc<RefCell<Vec<Vec<u8>>>>);
impl Tools for Writing {
    fn sha256(&self, bytes: &[u8]) -> [u8; 32] {
        sha256(bytes)
    }
    fn sign(&self, bytes: &[u8]) -> [u8; 64] {
        self.1.borrow_mut().push(bytes.to_vec());
        self.0.sign(bytes)
    }
    fn verify(&self, key: &[u8; 65], bytes: &[u8], signature: &[u8; 64]) -> bool {
        self.0.verify(key, bytes, signature)
    }
}
struct Closing {
    phone: Phone<Writing>,
    tools: Writing,
}
impl Closing {
    /// The step, then the app is closed, then the same message once more. Gives what was sent the first time and the state after.
    fn step(&mut self, event: impl Fn() -> PhoneEvent) -> (Vec<String>, PhoneState) {
        let first = self.phone.apply(0, event());
        self.close();
        let again = self.phone.apply(0, event());
        if matches!(event(), PhoneEvent::Got(_) | PhoneEvent::Connected) {
            assert_eq!(first.send, again.send, "after coming back it sent something else");
        }
        (first.send, again)
    }
    fn close(&mut self) {
        let saved = Saved::read(&self.phone.save(), &invite(1, &Device::new(100)), sha256).unwrap();
        self.phone = Phone::back(saved, &Device::new(1).raw(), self.tools.clone(), 0).unwrap();
    }
}

#[test]
fn the_drawing_survives_the_same_lock_goes_out_again_and_nothing_is_signed_twice() {
    // The other four, and what the coach's device collects from them. Phone 1 of this table does the same as ours.
    let mut l = Liar::<nearby::Real>::new();
    let tools = Writing(Device::new(1), Rc::default());
    let mut me = Closing { phone: Phone::new(invite(1, &l.key), &tools.0.raw(), tools.clone()).unwrap(), tools };
    let coach = l.key.clone();
    let got = |msg: &NearbyMsg| PhoneEvent::Got(coach.says("coach", msg));

    me.step(|| PhoneEvent::Connected);
    let key_hashes = std::array::from_fn(|i| l.keys[i].as_ref().map(|k| key_hash(i as u8 + 1, k)));
    me.step(|| got(&NearbyMsg::Joined { key_hashes: key_hashes.clone() }));
    me.step(|| got(&NearbyMsg::Keys { phone_keys: l.keys.clone() }));
    me.step(|| PhoneEvent::SameDigits);
    me.step(|| got(&NearbyMsg::Round { round: l.round.clone() }));

    let (sent, state) = me.step(|| PhoneEvent::Draw(draft(1)));
    me.close();
    assert_eq!(me.phone.apply(0, PhoneEvent::Clock).drawing, Some(draft(1)));
    assert!(sent.is_empty() && !state.locked && state.drawing == Some(draft(1)), "a drawing that is not locked stays here, and stays");

    let (locked, state) = me.step(|| PhoneEvent::Lock { draft: draft(1), secret: secret(1) });
    assert!(locked.len() == 1 && state.send.is_empty() && state.fault.unwrap().contains("locked already"));
    let (again, state) = me.step(|| got(&NearbyMsg::Round { round: l.round.clone() }));
    assert_eq!(again, locked, "another lock went out");
    assert!(state.locked && state.drawing == Some(draft(1)));
    let other = me.phone.apply(0, PhoneEvent::Lock { draft: draft(2), secret: secret(2) });
    assert!(other.send.is_empty() && other.drawing == Some(draft(1)));

    (1..=5).for_each(|n| l.lock(n));
    let (hashes, signatures) = (l.hashes.clone(), l.locks.clone());
    let (signed, state) = me.step(|| got(&NearbyMsg::List { round_id: "round-1".into(), hashes: hashes.clone(), signatures: signatures.clone() }));
    assert!(signed.len() == 1 && state.warnings.is_empty());

    let all = std::array::from_fn(|i| l.list(i as u8 + 1, &hashes));
    let (opened, _) = me.step(|| got(&NearbyMsg::AllSigned { round_id: "round-1".into(), signatures: all.clone() }));
    assert!(has_arrow(&opened));
    let arrow = |n: u8| {
        let protocol::Draft { path, leave_at, stamp, end_level, stroke_ms, hold } = draft(n);
        OpenedArrow { answer: Answer { path, leave_at, stamp, end_level, stroke_ms, hold, seat: seat(n), round_id: "round-1".into() }, secret: secret(n), late: false }
    };
    me.step(|| got(&NearbyMsg::Opened { round_id: "round-1".into(), arrows: Five((1..=5).map(arrow).collect()) }));
    me.close();
    let state = me.phone.apply(0, PhoneEvent::Clock);
    assert_eq!((state.seats, state.answers.len(), state.own, state.goals), (Some([Answered; 5]), 5, Own::Fine, Goals::NotOpened));

    // In the next round the phone drops, and shows its key once more.
    me.step(|| got(&NearbyMsg::Round { round: round("round-2") }));
    me.step(|| got(&NearbyMsg::Joined { key_hashes: key_hashes.clone() }));

    let signed = me.tools.1.borrow();
    for (i, bytes) in signed.iter().enumerate() {
        assert!(!signed[..i].contains(bytes), "the same bytes were signed twice");
    }
    for label in [&b"duck-lock-1"[..], b"duck-list-1"] {
        assert_eq!(signed.iter().filter(|b| b[4..].starts_with(label)).count(), 1);
    }
}

#[test]
fn a_new_round_starts_with_an_empty_drawing_and_an_old_one_does_not_come_back() {
    let mut t = Table::<nearby::Real>::drawing(3);
    t.phone(1, PhoneEvent::Draw(draft(1)));
    (1..=3).for_each(|n| t.lock(n));
    t.coach(nearby::CoachEvent::StartRound { round: round("round-2"), goals: goals("ignore"), salt: secret(98) });
    t.phones[0] = reopened(&t.phones[0], 1, 0);
    t.phone(1, PhoneEvent::Clock);
    assert!(!t.at[0].locked && t.at[0].drawing.is_none() && t.at[0].round.as_ref().unwrap().id == "round-2");
    let old = Device::new(100).says("coach", &NearbyMsg::Round { round: round("round-1") });
    t.phone(1, PhoneEvent::Got(old));
    assert!(t.at[0].fault.as_ref().unwrap().contains("That round is over"));
    t.lock(1);
    assert!(t.at[0].locked);
}

#[test]
fn the_30_seconds_start_again_and_are_never_shorter() {
    let mut l = Liar::<nearby::Real>::new();
    (1..=3).for_each(|n| l.lock(n));
    // The app was closed, and the new clock starts at nothing. It may not take the old start of the round for its own.
    l.phones[0] = reopened(&l.phones[0], 1, 500);
    let hashes = l.hashes.clone();
    l.now = 500 + WAIT_MS - 1;
    assert_eq!(l.list(1, &hashes), None);
    // The list was waiting when the app was closed once more.
    l.phones[0] = reopened(&l.phones[0], 1, 0);
    l.now = WAIT_MS - 1;
    assert!(l.act(1, PhoneEvent::Clock).send.is_empty());
    l.now = WAIT_MS;
    assert_eq!(l.act(1, PhoneEvent::Clock).send.len(), 1);
}

#[test]
fn a_text_from_another_room_or_seat_and_a_damaged_one_are_refused() {
    let mut t = Table::<nearby::Real>::drawing(3);
    t.lock(1);
    let text = t.phones[0].save();
    let coach = Device::new(100);
    let mine = invite(1, &coach);
    let read = |text: &str, invite: &Invite| Saved::read(text, invite, sha256).err();
    assert_eq!(read(&text, &mine), None);
    assert_eq!(read(&text, &Invite { room: "another-room".into(), ..mine.clone() }), Some(Unusable::OtherRoom));
    assert_eq!(read(&text, &invite(1, &Device::new(101))), Some(Unusable::OtherRoom), "the same name, and another coach's key");
    assert_eq!(read(&text, &invite(2, &coach)), Some(Unusable::OtherSeat));
    assert_eq!(read(&text, &Invite { seat_code: "code-9".into(), ..mine.clone() }), Some(Unusable::OtherSeat));
    let saved = Saved::read(&text, &mine, sha256).unwrap();
    assert_eq!(Phone::back(saved, &Device::new(2).raw(), Device::new(2), 0).err(), Some(Unusable::OtherKey));

    // One changed byte, anywhere, and a text that was cut short, anywhere.
    for at in 0..text.len() {
        let mut bytes = text.clone().into_bytes();
        bytes[at] = if bytes[at] == b'1' { b'2' } else { b'1' };
        assert_eq!(read(&String::from_utf8(bytes).unwrap(), &mine), Some(Unusable::Damaged), "byte {at}");
        assert_eq!(read(&text[..at], &mine), Some(Unusable::Damaged), "cut at {at}");
    }
    let next = text.replacen(r#""format":1"#, r#""format":2"#, 1);
    assert!(next != text && read(&next, &mine) == Some(Unusable::Damaged), "an app with another format does not guess");
}
