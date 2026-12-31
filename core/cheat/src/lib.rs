//! Six devices in one browser play one made-up round, and one of them cheats. Every rule is `nearby`'s own.
//! All this adds is the lines between the devices, a coach's device that lies, a player's phone that lies,
//! and a way to take one check out, so a test can see the cheat it stops get through.
use nearby::{Checks, Coach, CoachEvent, CoachState, ENOUGH, Invite, Phone, PhoneEvent, PhoneState, Real, To, Tools, base64url};
use p256::ecdsa::signature::{Signer, Verifier};
use p256::ecdsa::{Signature, SigningKey, VerifyingKey};
use protocol::{Draft, Goal, NearbyMsg, Places, Round, Seat, encode_nearby_msg, lock_bytes, message_bytes, parse_nearby_msg};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use wasm_bindgen::prelude::wasm_bindgen;

const ROOM: &str = "made-up-room";

/// What the page sends in. The round and the drawings are made up.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Play {
    cheat: Cheat,
    /// Takes out the one check that stops this cheat. Only the test of the page asks for it.
    unchecked: bool,
    round: Round,
    goals: Vec<Goal>,
    /// Seat 1 first.
    drafts: [Draft; 5],
    /// What seat 5 sends in place of its locked arrow.
    changed: Draft,
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "kebab-case")]
enum Cheat {
    Peek,
    ChangeArrow,
    MakeUpLock,
    DropOut,
    CallLate,
}

const OPENS_EARLY: u8 = 1;
const ANY_ARROW: u8 = 2;
const ANY_LOCK: u8 = 3;
const WAITS_FOR_ALL: u8 = 4;

/// The real phone with one check taken out. Each other answer is `Real`'s.
struct Without<const F: u8>;
impl<const F: u8> Checks for Without<F> {
    fn opens_by_itself(signed: bool, signers: usize) -> bool {
        match F {
            OPENS_EARLY => true,
            WAITS_FOR_ALL => signed && signers > ENOUGH + 1,
            _ => Real::opens_by_itself(signed, signers),
        }
    }
    fn arrow_fits(fits: bool) -> bool {
        F == ANY_ARROW || Real::arrow_fits(fits)
    }
    fn locks_are_real(real: bool) -> bool {
        F == ANY_LOCK || Real::locks_are_real(real)
    }
}

/// The page's own keys. The same number gives the same key, which is fine for a made-up round and for nothing else.
#[derive(Clone)]
struct Device(SigningKey);
impl Device {
    fn new(n: u8) -> Self {
        let mut raw = [0; 32];
        raw[31] = n;
        Self(SigningKey::from_slice(&raw).expect("a small number is a key"))
    }
    fn raw(&self) -> [u8; 65] {
        self.0.verifying_key().to_encoded_point(false).as_bytes().try_into().expect("an open point is 65 bytes")
    }
    /// A message signed by this device, true or not.
    fn says(&self, from: &str, msg: &NearbyMsg) -> String {
        let text = encode_nearby_msg(msg);
        json!({ "msg": text, "signature": base64url(&self.sign(&message_bytes(ROOM, from, &text))) }).to_string()
    }
}
impl Tools for Device {
    fn sha256(&self, bytes: &[u8]) -> [u8; 32] {
        Sha256::digest(bytes).into()
    }
    fn sign(&self, bytes: &[u8]) -> [u8; 64] {
        let signature: Signature = self.0.sign(bytes);
        signature.to_bytes().into()
    }
    fn verify(&self, key: &[u8; 65], bytes: &[u8], signature: &[u8; 64]) -> bool {
        matches!((VerifyingKey::from_sec1_bytes(key), Signature::from_slice(signature)), (Ok(k), Ok(s)) if k.verify(bytes, &s).is_ok())
    }
}

const COACH: u8 = 100;

fn read(line: &str) -> Option<NearbyMsg> {
    let line: Value = serde_json::from_str(line).ok()?;
    parse_nearby_msg(line["msg"].as_str()?).ok()
}
fn seat(n: u8) -> Seat {
    Seat::try_from(n).expect("seats are 1 to 5")
}
fn secret(n: u8) -> String {
    base64url(&[n; 32])
}

struct Table<C> {
    coach: Coach<Device>,
    coach_at: CoachState,
    phones: Vec<Phone<Device, C>>,
    at: Vec<PhoneState>,
    up: [bool; 5],
    /// Everything the phones sent, in order.
    sent: Vec<(u8, String)>,
    /// Seat 5's arrow is kept back on its way, so it can send another.
    hold_arrow: bool,
    /// The coach's device says this seat was late.
    calls_late: Option<u8>,
}

impl<C: Checks> Table<C> {
    fn phone(&mut self, n: u8, event: PhoneEvent) {
        let i = usize::from(n) - 1;
        self.at[i] = self.phones[i].apply(0, event);
        for line in std::mem::take(&mut self.at[i].send) {
            if self.hold_arrow && n == 5 && matches!(read(&line), Some(NearbyMsg::Open { .. })) {
                continue;
            }
            self.sent.push((n, line.clone()));
            if self.up[i] {
                self.coach(CoachEvent::Got(line));
            }
        }
    }

    fn coach(&mut self, event: CoachEvent) {
        self.coach_at = self.coach.apply(0, event);
        let mut lines: VecDeque<_> = std::mem::take(&mut self.coach_at.send).into();
        while let Some((to, mut line)) = lines.pop_front() {
            if let (Some(late), Some(NearbyMsg::Opened { round_id, mut arrows })) = (self.calls_late, read(&line)) {
                arrows.0.iter_mut().filter(|a| u8::from(a.answer.seat) == late).for_each(|a| a.late = true);
                line = Device::new(COACH).says("coach", &NearbyMsg::Opened { round_id, arrows });
            }
            for n in 1..=5 {
                if self.up[usize::from(n) - 1] && (to == To::All || to == To::One(seat(n))) {
                    self.phone(n, PhoneEvent::Got(line.clone()));
                }
            }
        }
    }

    /// A message the coach's device makes up and signs with its own key.
    fn coach_lies(&mut self, msg: &NearbyMsg) {
        let line = Device::new(COACH).says("coach", msg);
        (1..=5).for_each(|n| self.phone(n, PhoneEvent::Got(line.clone())));
    }

    fn lock(&mut self, n: u8, draft: &Draft) {
        self.phone(n, PhoneEvent::Lock { draft: draft.clone(), secret: secret(n) });
    }

    /// Five phones joined, the digits were read aloud, and the round is on every screen.
    fn drawing(round: &Round, goals: &[Goal]) -> Self {
        let coach = Device::new(COACH);
        let invite = |n: u8| Invite { room: ROOM.into(), room_key: base64url(&coach.raw()), seat: seat(n), seat_code: format!("code-{n}") };
        let phones = (1..=5).map(|n| Phone::with_checks(invite(n), &Device::new(n).raw(), Device::new(n)).expect("the coach's key is a key")).collect();
        let codes = std::array::from_fn(|i| format!("code-{}", i + 1));
        let mut table = Self {
            coach: Coach::new(ROOM.into(), &coach.raw(), codes, coach),
            coach_at: CoachState::default(),
            phones,
            at: vec![PhoneState::default(); 5],
            up: [true; 5],
            sent: vec![],
            hold_arrow: false,
            calls_late: None,
        };
        (1..=5).for_each(|n| table.phone(n, PhoneEvent::Connected));
        table.coach(CoachEvent::CloseJoining);
        (1..=5).for_each(|n| table.phone(n, PhoneEvent::SameDigits));
        table.coach(CoachEvent::StartRound { round: round.clone(), goals: goals.to_vec(), salt: secret(99) });
        table
    }

    /// The arrows that reached the coach's device, as it could draw them.
    fn coach_holds(&self) -> Vec<Value> {
        let arrows = self.sent.iter().filter_map(|(n, line)| match read(line)? {
            NearbyMsg::Open { draft, .. } => Some((*n, json!({ "seat": n, "path": draft.path }))),
            _ => None,
        });
        arrows.collect::<std::collections::BTreeMap<_, _>>().into_values().collect()
    }

    /// The fingerprint and signature each phone locked with.
    fn commits(&self) -> (Places, Places) {
        let mut both = (Places::default(), Places::default());
        for (n, line) in &self.sent {
            if let Some(NearbyMsg::Commit { hash, signature, .. }) = read(line) {
                let i = usize::from(*n) - 1;
                (both.0[i], both.1[i]) = (Some(hash), Some(signature));
            }
        }
        both
    }
}

fn run<C: Checks>(play: &Play) -> Value {
    let Play { cheat, round, goals, drafts, changed, .. } = play;
    let mut table = Table::<C>::drawing(round, goals);
    let got_through = match cheat {
        // Seat 5 is still drawing. The coach's device sends the four locks as if the round were closed.
        Cheat::Peek | Cheat::MakeUpLock => {
            (1..=4).for_each(|n| table.lock(n, &drafts[usize::from(n) - 1]));
            let (mut hashes, mut signatures) = table.commits();
            if matches!(cheat, Cheat::MakeUpLock) {
                // It has no key of seat 5, so it signs the made-up lock with its own.
                let coach = Device::new(COACH);
                let hash: String = coach.sha256(b"a made-up lock").iter().map(|b| format!("{b:02x}")).collect();
                let keys: Places = std::array::from_fn(|i| Some(base64url(&Device::new(i as u8 + 1).raw())));
                let room_key = base64url(&coach.raw());
                signatures[4] = Some(base64url(&coach.sign(&lock_bytes(ROOM, &room_key, &keys, table.at[0].round.as_ref().expect("on every screen"), seat(5), &hash))));
                hashes[4] = Some(hash);
            }
            let round_id = round.id.clone();
            table.coach_lies(&NearbyMsg::List { round_id: round_id.clone(), hashes, signatures });
            // Whatever the phones signed, it passes round.
            let mut signed = Places::default();
            for (n, line) in &table.sent {
                if let Some(NearbyMsg::ListSigned { signature, .. }) = read(line) {
                    signed[usize::from(*n) - 1] = Some(signature);
                }
            }
            if signed.iter().any(Option::is_some) {
                table.coach_lies(&NearbyMsg::AllSigned { round_id, signatures: signed });
            }
            !table.coach_holds().is_empty()
        }
        // Seat 5 locks, sees the other four, then sends another arrow from a phone that was tampered with.
        Cheat::ChangeArrow => {
            table.hold_arrow = true;
            (1..=5).for_each(|n| table.lock(n, &drafts[usize::from(n) - 1]));
            table.coach(CoachEvent::GoOn);
            let Draft { path, leave_at, stamp, end_level, stroke_ms, hold } = changed.clone();
            let draft = Draft { path, leave_at, stamp, end_level, stroke_ms, hold };
            let open = NearbyMsg::Open { round_id: round.id.clone(), seat: seat(5), draft, secret: secret(5) };
            table.coach(CoachEvent::Got(Device::new(5).says("5", &open)));
            table.at[..4].iter().any(|s| s.answers.iter().any(|a| u8::from(a.seat) == 5 && a.path == changed.path))
        }
        // Seat 5 locks and switches the phone off, hoping that nobody gets to see anything.
        Cheat::DropOut => {
            table.lock(5, &drafts[4]);
            table.up[4] = false;
            table.coach(CoachEvent::Dropped(seat(5)));
            (1..=4).for_each(|n| table.lock(n, &drafts[usize::from(n) - 1]));
            table.at[..4].iter().all(|s| s.seats.is_none())
        }
        // Everyone is on time. The coach's device says seat 3 was not.
        Cheat::CallLate => {
            table.calls_late = Some(3);
            (1..=5).for_each(|n| table.lock(n, &drafts[usize::from(n) - 1]));
            table.at.iter().any(|s| s.seats.as_ref().is_some_and(|seats| seats[2] == protocol::SeatState::OpenedLate))
        }
    };

    let screens: Vec<Value> = table
        .at
        .iter()
        .map(|s| {
            let says = s.warnings.last().map(|w| w.text.to_string()).or_else(|| s.fault.clone());
            let arrows: Vec<Value> = s.answers.iter().map(|a| json!({ "seat": a.seat, "path": a.path })).collect();
            json!({ "seats": s.seats, "arrows": arrows, "says": says, "locked": s.locked })
        })
        .collect();
    let (hashes, _) = table.commits();
    json!({
        "gotThrough": got_through,
        "digits": table.at[0].digits,
        "coach": { "arrows": table.coach_holds(), "fingerprints": hashes.iter().flatten().count() },
        "screens": screens,
    })
}

fn play_json(input: &str) -> Result<String, String> {
    let play: Play = serde_json::from_str(input).map_err(|e| e.to_string())?;
    let out = match (play.unchecked, play.cheat) {
        (false, _) | (true, Cheat::CallLate) => run::<Real>(&play),
        (true, Cheat::Peek) => run::<Without<OPENS_EARLY>>(&play),
        (true, Cheat::ChangeArrow) => run::<Without<ANY_ARROW>>(&play),
        (true, Cheat::MakeUpLock) => run::<Without<ANY_LOCK>>(&play),
        (true, Cheat::DropOut) => run::<Without<WAITS_FOR_ALL>>(&play),
    };
    Ok(out.to_string())
}

/// One made-up round with one cheat in it. JSON text in and out, the same as the reader.
#[wasm_bindgen]
pub fn play(input: &str) -> String {
    play_json(input).unwrap_or_else(|why| json!({ "error": why }).to_string())
}
