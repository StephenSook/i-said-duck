//! A made-up table of six devices, with real SHA-256 and P-256 from test-only packages.
#![allow(dead_code)] // each test file uses its own part
use nearby::{Checks, Coach, CoachEvent, CoachState, Invite, Phone, PhoneEvent, PhoneState, Real, Saved, To, Tools, base64url};
use p256::ecdsa::signature::{Signer, Verifier};
use p256::ecdsa::{Signature, SigningKey, VerifyingKey};
use protocol::{Draft, Goal, NearbyMsg, Places, Round, Seat, encode_nearby_msg, key_bytes, list_bytes, lock_bytes, message_bytes, parse_nearby_msg};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;

pub const ROOM: &str = "made-up-room";

#[derive(Clone)]
pub struct Device(pub SigningKey);
impl Device {
    /// The same number gives the same key, so a failure can be run again.
    pub fn new(n: u64) -> Self {
        let mut raw = [0; 32];
        raw[24..].copy_from_slice(&n.to_be_bytes());
        Self(SigningKey::from_slice(&raw).unwrap())
    }
    pub fn raw(&self) -> [u8; 65] {
        self.0.verifying_key().to_encoded_point(false).as_bytes().try_into().unwrap()
    }
    pub fn key(&self) -> String {
        base64url(&self.raw())
    }
    /// A message as this device would send it, true or not.
    pub fn says(&self, from: &str, msg: &NearbyMsg) -> String {
        let text = encode_nearby_msg(msg);
        json!({ "msg": text, "signature": base64url(&self.sign(&message_bytes(ROOM, from, &text))) }).to_string()
    }
}
impl Tools for Device {
    fn sha256(&self, bytes: &[u8]) -> [u8; 32] {
        sha256(bytes)
    }
    fn sign(&self, bytes: &[u8]) -> [u8; 64] {
        let signature: Signature = self.0.sign(bytes);
        signature.to_bytes().into()
    }
    fn verify(&self, key: &[u8; 65], bytes: &[u8], signature: &[u8; 64]) -> bool {
        matches!((VerifyingKey::from_sec1_bytes(key), Signature::from_slice(signature)), (Ok(k), Ok(s)) if k.verify(bytes, &s).is_ok())
    }
}
pub fn sha256(bytes: &[u8]) -> [u8; 32] {
    Sha256::digest(bytes).into()
}
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn read(line: &str) -> NearbyMsg {
    parse_nearby_msg(serde_json::from_str::<Value>(line).unwrap()["msg"].as_str().unwrap()).unwrap()
}
pub fn seat(n: u8) -> Seat {
    Seat::try_from(n).unwrap()
}
pub fn secret(n: u8) -> String {
    base64url(&[n; 32])
}
/// An arrow of about 20 metres. Only these hold 701, so a test can look for it in what was sent.
pub fn draft(n: u8) -> Draft {
    serde_json::from_value(json!({ "path": [{ "x": 2, "y": 2 * n }, { "x": 20.701 + f64::from(n), "y": 3 }], "leaveAt": 1, "stamp": null, "endLevel": 0 })).unwrap()
}
pub fn round(id: &str) -> Round {
    let file: Value = serde_json::from_str(include_str!("../../../../contracts/fixtures/nearby/round.json")).unwrap();
    let mut round: Round = serde_json::from_value(file["msg"]["round"].clone()).unwrap();
    round.id = id.into();
    round
}
pub fn goals(how: &str) -> Vec<Goal> {
    serde_json::from_value(json!([{ "who": "any", "how": how, "grade": "best" }])).unwrap()
}
pub fn invite(n: u8, coach: &Device) -> Invite {
    Invite { room: ROOM.into(), room_key: coach.key(), seat: seat(n), seat_code: format!("code-{n}") }
}
pub fn key_hash(n: u8, key: &str) -> String {
    hex(&sha256(&key_bytes(ROOM, seat(n), key)))
}
pub fn sign_list(by: &Device, coach: &Device, keys: &Places, round: &Round, hashes: &Places) -> String {
    base64url(&by.sign(&list_bytes(ROOM, &coach.key(), keys, round, hashes)))
}
pub fn sign_lock(by: &Device, coach: &Device, keys: &Places, round: &Round, n: u8, hash: &str) -> String {
    base64url(&by.sign(&lock_bytes(ROOM, &coach.key(), keys, round, seat(n), hash)))
}
/// True if an arrow is among these messages.
pub fn has_arrow(lines: &[String]) -> bool {
    lines.iter().any(|l| matches!(read(l), NearbyMsg::Open { .. }))
}

/// The phone as it comes back after its app was closed. The key store kept its key, and the app what `save` gave.
pub fn reopened<C: Checks>(phone: &Phone<Device, C>, n: u8, now: u64) -> Phone<Device, C> {
    let saved = Saved::read(&phone.save(), &invite(n, &Device::new(100)), sha256).unwrap();
    Phone::back_with_checks(saved, &Device::new(n.into()).raw(), Device::new(n.into()), now).unwrap()
}
/// One step of a phone. In tests/closed.rs its app is closed and opened again after every single one.
fn step<C: Checks>(phone: &mut Phone<Device, C>, n: u8, now: u64, event: PhoneEvent) -> PhoneState {
    let state = phone.apply(now, event);
    if env!("CARGO_CRATE_NAME") == "closed" {
        *phone = reopened(phone, n, 0);
    }
    state
}

/// An honest coach's device and its phones, with a line between them that can drop.
pub struct Table<C = Real> {
    pub now: u64,
    pub coach: Coach<Device>,
    pub phones: Vec<Phone<Device, C>>,
    pub up: Vec<bool>,
    pub at: Vec<PhoneState>,
    pub coach_at: CoachState,
    /// Everything the phones sent, in order.
    pub sent: Vec<(u8, String)>,
}
impl<C: Checks> Table<C> {
    /// This many phones, connected. Joining is still open.
    pub fn joining(count: u8) -> Self {
        let coach = Device::new(100);
        let phones: Vec<_> = (1..=count).map(|n| Phone::with_checks(invite(n, &coach), &Device::new(n.into()).raw(), Device::new(n.into())).unwrap()).collect();
        let codes = std::array::from_fn(|i| format!("code-{}", i + 1));
        let mut table = Self {
            now: 0,
            coach: Coach::new(ROOM.into(), &coach.raw(), codes, coach),
            up: vec![true; phones.len()],
            at: vec![PhoneState::default(); phones.len()],
            phones,
            coach_at: CoachState::default(),
            sent: vec![],
        };
        (1..=count).for_each(|n| table.phone(n, PhoneEvent::Connected));
        table
    }
    /// The digits were read aloud, and a round is on every screen.
    pub fn drawing(count: u8) -> Self {
        let mut table = Self::joining(count);
        table.coach(CoachEvent::CloseJoining);
        (1..=count).for_each(|n| table.phone(n, PhoneEvent::SameDigits));
        table.coach(CoachEvent::StartRound { round: round("round-1"), goals: goals("ignore"), salt: secret(99) });
        table
    }
    pub fn lock(&mut self, n: u8) {
        self.phone(n, PhoneEvent::Lock { draft: draft(n), secret: secret(n) });
    }
    pub fn phone(&mut self, n: u8, event: PhoneEvent) {
        let i = usize::from(n) - 1;
        self.at[i] = step(&mut self.phones[i], n, self.now, event);
        for line in std::mem::take(&mut self.at[i].send) {
            self.sent.push((n, line.clone()));
            if self.up[i] {
                self.coach(CoachEvent::Got(line));
            }
        }
    }
    pub fn coach(&mut self, event: CoachEvent) {
        self.coach_at = self.coach.apply(self.now, event);
        let fault = self.coach_at.fault.clone();
        let mut lines: VecDeque<_> = std::mem::take(&mut self.coach_at.send).into();
        while let Some((to, line)) = lines.pop_front() {
            for n in 1..=self.phones.len() as u8 {
                if self.up[usize::from(n) - 1] && (to == To::All || to == To::One(seat(n))) {
                    self.phone(n, PhoneEvent::Got(line.clone()));
                }
            }
        }
        self.coach_at.fault = fault.or(self.coach_at.fault.take());
    }
    pub fn drop(&mut self, n: u8) {
        self.up[usize::from(n) - 1] = false;
        self.coach(CoachEvent::Dropped(seat(n)));
    }
    pub fn back(&mut self, n: u8) {
        self.up[usize::from(n) - 1] = true;
        self.phone(n, PhoneEvent::Connected);
    }
}

/// Real phones, and a coach's device that says whatever a test wants. It holds the coach's key and no phone's key.
pub struct Liar<C = Real> {
    pub key: Device,
    pub phones: Vec<Phone<Device, C>>,
    pub at: Vec<PhoneState>,
    pub keys: Places,
    pub round: Round,
    pub hashes: Places,
    /// The signature that came with each fingerprint.
    pub locks: Places,
    pub now: u64,
}
impl<C: Checks> Liar<C> {
    /// Five honest phones with the right keys, on the same round.
    pub fn new() -> Self {
        Self::shown(|_| round("round-1"))
    }
    /// The same, but the coach's device shows each phone the round it likes. `round` is what phone 1 sees.
    pub fn shown(rounds: impl Fn(u8) -> Round) -> Self {
        let mut all = Self::hidden();
        all.round = rounds(1);
        let keys: Places = std::array::from_fn(|i| Some(Device::new(i as u64 + 1).key()));
        let key_hashes: Places = std::array::from_fn(|i| Some(key_hash(i as u8 + 1, keys[i].as_ref().unwrap())));
        for n in 1..=5 {
            all.tell(n, NearbyMsg::Joined { key_hashes: key_hashes.clone() });
            all.tell(n, NearbyMsg::Keys { phone_keys: keys.clone() });
            all.act(n, PhoneEvent::SameDigits);
            all.tell(n, NearbyMsg::Round { round: rounds(n) });
        }
        all.keys = keys;
        all
    }
    /// Five phones that were told nothing yet.
    pub fn hidden() -> Self {
        let key = Device::new(100);
        let phones = (1..=5).map(|n| Phone::with_checks(invite(n, &key), &Device::new(n.into()).raw(), Device::new(n.into())).unwrap()).collect();
        Self { key, phones, at: vec![PhoneState::default(); 5], keys: Default::default(), round: round("round-1"), hashes: Default::default(), locks: Default::default(), now: 0 }
    }
    pub fn act(&mut self, n: u8, event: PhoneEvent) -> &PhoneState {
        let i = usize::from(n) - 1;
        self.at[i] = step(&mut self.phones[i], n, self.now, event);
        &self.at[i]
    }
    pub fn tell(&mut self, n: u8, msg: NearbyMsg) -> &PhoneState {
        let line = self.key.says("coach", &msg);
        self.act(n, PhoneEvent::Got(line))
    }
    pub fn lock(&mut self, n: u8) {
        self.act(n, PhoneEvent::Lock { draft: draft(n), secret: secret(n) });
        let Some(NearbyMsg::Commit { hash, signature, .. }) = self.at[usize::from(n) - 1].send.first().map(|l| read(l)) else { panic!("{:?}", self.at[usize::from(n) - 1].fault) };
        self.hashes[usize::from(n) - 1] = Some(hash);
        self.locks[usize::from(n) - 1] = Some(signature);
    }
    /// Shows a list to one phone, and gives back its signature if it signed. Each lock that came goes with its own signature.
    /// The coach's device has none for a made-up one, so it signs that itself.
    pub fn list(&mut self, n: u8, hashes: &Places) -> Option<String> {
        let signatures = std::array::from_fn(|i| {
            let hash = hashes[i].as_ref()?;
            if hashes[i] == self.hashes[i] { self.locks[i].clone() } else { Some(sign_lock(&self.key, &self.key, &self.keys, &self.round, i as u8 + 1, hash)) }
        });
        self.list_with(n, hashes, &signatures)
    }
    pub fn list_with(&mut self, n: u8, hashes: &Places, signatures: &Places) -> Option<String> {
        let state = self.tell(n, NearbyMsg::List { round_id: self.round.id.clone(), hashes: hashes.clone(), signatures: signatures.clone() });
        state.send.iter().find_map(|l| if let NearbyMsg::ListSigned { signature, .. } = read(l) { Some(signature) } else { None })
    }
    /// Shows these signatures to one phone. True if its arrow came out.
    pub fn signatures(&mut self, n: u8, signatures: &Places) -> bool {
        has_arrow(&self.tell(n, NearbyMsg::AllSigned { round_id: self.round.id.clone(), signatures: signatures.clone() }).send)
    }
}
/// Only these seats keep what they have.
pub fn only(places: &Places, keep: &[u8]) -> Places {
    std::array::from_fn(|i| places[i].clone().filter(|_| keep.contains(&(i as u8 + 1))))
}
