//! The bridge as an app sees it: texts, lines and screens. The rules themselves are tested in core/nearby.
use duck_core::{
    CoachGoals, CoachRoom, CoachState, DeviceTools, DuckError, Outgoing, OwnArrow, PhoneRoom, PhoneState, RoomKey, RoomStore, SeatState, ServerRoom, ToolError, Unusable,
    forget_room,
};
use p256::ecdsa::signature::{Signer, Verifier};
use p256::ecdsa::{Signature, SigningKey, VerifyingKey};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, Mutex};

/// The system tools of one made-up device. Every key and every random byte it gave is written down, so a test can look for them.
#[derive(Clone, Default)]
struct Device(Arc<Made>);
#[derive(Default)]
struct Made {
    number: u64,
    count: AtomicU64,
    keys: Mutex<Vec<Vec<u8>>>,
    /// The private halves, only so a test can look for them.
    private: Mutex<Vec<Vec<u8>>>,
    /// The key store. It is still there when the app was closed.
    kept: Mutex<HashMap<String, SigningKey>>,
    /// Everything any key of this device signed.
    signed: Mutex<Vec<Vec<u8>>>,
    randoms: Mutex<Vec<Vec<u8>>>,
    broken: AtomicBool,
    short: AtomicBool,
}
struct Key(SigningKey, Arc<Made>);
impl Device {
    fn new(number: u64) -> Self {
        Self(Arc::new(Made { number, ..Default::default() }))
    }
    fn bytes(&self) -> Vec<u8> {
        Sha256::digest([self.0.number.to_be_bytes(), self.0.count.fetch_add(1, SeqCst).to_be_bytes()].concat()).to_vec()
    }
    fn make(&self) -> SigningKey {
        let bytes = self.bytes();
        let key = SigningKey::from_slice(&bytes).unwrap();
        self.0.keys.lock().unwrap().push(key.verifying_key().to_encoded_point(false).as_bytes().to_vec());
        self.0.private.lock().unwrap().push(bytes);
        key
    }
    fn signed(&self, label: &[u8]) -> Vec<Vec<u8>> {
        self.0.signed.lock().unwrap().iter().filter(|b| b[4..].starts_with(label)).cloned().collect()
    }
}
fn ok(made: &Made, bytes: Vec<u8>) -> Result<Vec<u8>, ToolError> {
    match (made.broken.load(SeqCst), made.short.load(SeqCst)) {
        (true, _) => Err(ToolError::Failed { why: "made-up fault".into() }),
        (_, true) => Ok(bytes[1..].to_vec()),
        _ => Ok(bytes),
    }
}
impl DeviceTools for Device {
    fn new_key(&self) -> Result<Arc<dyn RoomKey>, ToolError> {
        Ok(Arc::new(Key(self.make(), self.0.clone())))
    }
    fn new_kept_key(&self, name: String) -> Result<Arc<dyn RoomKey>, ToolError> {
        let key = self.make();
        self.0.kept.lock().unwrap().insert(name, key.clone());
        Ok(Arc::new(Key(key, self.0.clone())))
    }
    fn kept_key(&self, name: String) -> Result<Option<Arc<dyn RoomKey>>, ToolError> {
        Ok(self.0.kept.lock().unwrap().get(&name).map(|key| Arc::new(Key(key.clone(), self.0.clone())) as Arc<dyn RoomKey>))
    }
    fn forget_key(&self, name: String) -> Result<(), ToolError> {
        ok(&self.0, vec![0])?;
        self.0.kept.lock().unwrap().remove(&name);
        Ok(())
    }
    fn sha256(&self, bytes: Vec<u8>) -> Result<Vec<u8>, ToolError> {
        ok(&self.0, Sha256::digest(bytes).to_vec())
    }
    fn verify(&self, key: Vec<u8>, bytes: Vec<u8>, signature: Vec<u8>) -> Result<bool, ToolError> {
        Ok(matches!((VerifyingKey::from_sec1_bytes(&key), Signature::from_slice(&signature)), (Ok(k), Ok(s)) if k.verify(&bytes, &s).is_ok()))
    }
    fn random(&self, count: i32) -> Result<Vec<u8>, ToolError> {
        let bytes = self.bytes()[..count as usize].to_vec();
        self.0.randoms.lock().unwrap().push(bytes.clone());
        ok(&self.0, bytes)
    }
}
impl RoomKey for Key {
    fn public_key(&self) -> Result<Vec<u8>, ToolError> {
        ok(&self.1, self.0.verifying_key().to_encoded_point(false).as_bytes().to_vec())
    }
    fn sign(&self, bytes: Vec<u8>) -> Result<Vec<u8>, ToolError> {
        let signature: Signature = self.0.sign(&bytes);
        self.1.signed.lock().unwrap().push(bytes);
        ok(&self.1, signature.to_bytes().to_vec())
    }
}

/// Where one made-up app stores its text. It is still there when the app was closed.
#[derive(Clone, Default)]
struct Disk(Arc<(Mutex<Option<String>>, AtomicBool)>);
impl Disk {
    fn text(&self) -> Option<String> {
        self.0.0.lock().unwrap().clone()
    }
    fn fail(&self, on: bool) {
        self.0.1.store(on, SeqCst);
    }
    fn put(&self, text: Option<String>) -> Result<(), ToolError> {
        if self.0.1.load(SeqCst) {
            return Err(ToolError::Failed { why: "the disk is full".into() });
        }
        *self.0.0.lock().unwrap() = text;
        Ok(())
    }
}
impl RoomStore for Disk {
    fn save(&self, state: String) -> Result<(), ToolError> {
        self.put(Some(state))
    }
    fn clear(&self) -> Result<(), ToolError> {
        self.put(None)
    }
}
fn signature(line: &str) -> Option<String> {
    Some(serde_json::from_str::<Value>(line).unwrap()["signature"].as_str()?.into())
}

const FIXTURES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../contracts/fixtures");
fn fixture(name: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(format!("{FIXTURES}/{name}")).unwrap()).unwrap()
}
fn round(id: &str) -> String {
    let mut round = fixture("nearby/round.json")["msg"]["round"].clone();
    round["id"] = id.into();
    round.to_string()
}
fn goals() -> String {
    json!([{ "who": "any", "how": "ignore", "grade": "best" }]).to_string()
}
/// Only an arrow holds .701. A hash or a signature never has a dot, so a test can look for it in what was sent.
fn draft(n: i64) -> String {
    json!({ "path": [{ "x": 2, "y": 2 * n }, { "x": 20.701 + n as f64, "y": 3 }], "leaveAt": 1, "stamp": null, "endLevel": 0 }).to_string()
}
fn kind(line: &str) -> String {
    let signed: Value = serde_json::from_str(line).unwrap();
    serde_json::from_str::<Value>(signed["msg"].as_str().unwrap()).unwrap()["type"].as_str().unwrap().into()
}

/// The app of phone 2 is closed at one of its steps.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Closed {
    /// The step ran, and the app was gone before the new state was stored.
    BeforeStored,
    /// The state was stored, and the app was gone before anything was sent.
    BeforeSent,
}

/// A coach's device and phones 1 to `count`. Phone n starts on line n. `wire` holds what was sent on each line.
struct Table {
    /// The coach's clock, and the one all phones share.
    now: Arc<AtomicU64>,
    phones_now: Arc<AtomicU64>,
    coach_tools: Device,
    coach: CoachRoom,
    at: CoachState,
    tools: Vec<Device>,
    disks: Vec<Disk>,
    phones: Vec<PhoneRoom>,
    /// How many steps phone 2 has taken, and at which one its app is closed.
    steps: usize,
    close: Option<(usize, Closed)>,
    /// Its line is gone, and it is not back yet.
    away: bool,
    phone_at: Vec<PhoneState>,
    /// The line each phone listens on. Nothing while it is away.
    line_of: HashMap<i64, i64>,
    to_phones: Vec<Outgoing>,
    from_phones: Vec<(i64, String)>,
}
impl Table {
    fn joining(count: i64) -> Self {
        let (now, phones_now) = (Arc::new(AtomicU64::new(0)), Arc::new(AtomicU64::new(0)));
        let clock = |now: &Arc<AtomicU64>| {
            let now = now.clone();
            Box::new(move || now.load(SeqCst))
        };
        let coach_tools = Device::new(100);
        let coach = CoachRoom::with_clock(Arc::new(coach_tools.clone()), clock(&now)).unwrap();
        let tools: Vec<_> = (1..=count).map(|n| Device::new(n as u64)).collect();
        let disks: Vec<_> = tools.iter().map(|_| Disk::default()).collect();
        let phones: Vec<_> = std::iter::zip(&tools, &disks)
            .zip(coach.invites())
            .map(|((tools, disk), invite)| PhoneRoom::with_clock(invite, Arc::new(tools.clone()), Arc::new(disk.clone()), clock(&phones_now)).unwrap())
            .collect();
        let phone_at = phones.iter().map(|p| p.tick().unwrap()).collect();
        let at = coach.lost(0).unwrap();
        let mut table = Self {
            now,
            phones_now,
            coach_tools,
            coach,
            at,
            tools,
            disks,
            phones,
            steps: 0,
            close: None,
            away: false,
            phone_at,
            line_of: HashMap::new(),
            to_phones: vec![],
            from_phones: vec![],
        };
        (1..=count).for_each(|n| table.connect(n, n));
        table
    }
    fn drawing(count: i64) -> Self {
        let mut t = Self::joining(count);
        t.coach(|c| c.close_joining());
        (1..=count).for_each(|n| t.phone(n, |p| p.same_digits()));
        t.coach(|c| c.start_round(round("round-1"), goals()));
        assert_eq!(t.at.fault, None);
        t
    }
    fn connect(&mut self, n: i64, line: i64) {
        self.line_of.insert(line, n);
        self.phone_on(n, line, |p| p.connected());
    }
    fn lose(&mut self, line: i64) {
        self.line_of.remove(&line);
        self.coach(|c| c.lost(line));
    }
    fn phone(&mut self, n: i64, act: impl Fn(&PhoneRoom) -> Result<PhoneState, DuckError>) {
        // A phone sends on its newest line.
        let line = self.line_of.iter().filter(|(_, of)| **of == n).map(|(line, _)| *line).max().unwrap_or(-n);
        self.phone_on(n, line, act);
    }
    fn phone_on(&mut self, n: i64, line: i64, act: impl Fn(&PhoneRoom) -> Result<PhoneState, DuckError>) {
        if let Some(state) = self.step(n, act) {
            self.phone_said(n, line, state);
        }
    }
    /// One step of one phone. Nothing if its app was closed in it.
    fn step(&mut self, n: i64, act: impl Fn(&PhoneRoom) -> Result<PhoneState, DuckError>) -> Option<PhoneState> {
        let i = n as usize - 1;
        self.steps += usize::from(n == 2);
        let closed = self.close.filter(|(at, _)| n == 2 && *at == self.steps).map(|(_, how)| how);
        self.disks[i].fail(closed == Some(Closed::BeforeStored));
        let result = act(&self.phones[i]);
        self.disks[i].fail(false);
        if closed.is_some() {
            // A step that changes nothing has nothing to store, so then the full disk is not noticed.
            assert!(result.is_ok() || matches!(result, Err(DuckError::NotSaved { .. })), "{result:?}");
            self.phones[i] = self.reopened(n).unwrap();
            self.line_of.retain(|_, of| *of != n);
            self.away = true;
            return None;
        }
        let state = result.unwrap();
        // The order the bridge must keep: what is about to leave is in the store already.
        let stored: Value = serde_json::from_str(&self.disks[i].text().unwrap()).unwrap();
        for signature in state.send.iter().filter_map(|line| signature(line)) {
            assert!(stored["state"].as_str().unwrap().contains(&signature), "something signed would leave before it was stored");
        }
        Some(state)
    }
    /// What the app gets when it opens again: its key store, its disk, and a new clock.
    fn reopened(&self, n: i64) -> Result<PhoneRoom, DuckError> {
        let (tools, disk, now) = (self.tools[n as usize - 1].clone(), self.disks[n as usize - 1].clone(), self.phones_now.clone());
        PhoneRoom::back_with_clock(self.coach.invites()[n as usize - 1].clone(), disk.text().unwrap(), Arc::new(tools), Arc::new(disk), Box::new(move || now.load(SeqCst)))
    }
    fn phone_said(&mut self, n: i64, line: i64, state: PhoneState) {
        let i = n as usize - 1;
        self.phone_at[i] = state;
        for text in std::mem::take(&mut self.phone_at[i].send) {
            self.from_phones.push((n, text.clone()));
            if self.line_of.contains_key(&line) {
                self.coach_said(self.coach.got(line, text).unwrap());
            }
        }
    }
    fn coach(&mut self, act: impl Fn(&CoachRoom) -> Result<CoachState, DuckError>) {
        let state = act(&self.coach).unwrap();
        self.coach_said(state);
    }
    fn coach_said(&mut self, mut state: CoachState) {
        let mut waiting: VecDeque<_> = std::mem::take(&mut state.send).into();
        self.at = state;
        while let Some(out) = waiting.pop_front() {
            self.to_phones.push(out.clone());
            if let Some(&n) = self.line_of.get(&out.line) {
                self.phone_on(n, out.line, |p| p.got(out.text.clone()));
            }
        }
    }
    /// What kinds of message went out on this line since the last time this was asked.
    fn on(&self, line: i64, since: usize) -> Vec<String> {
        self.to_phones[since..].iter().filter(|o| o.line == line).map(|o| kind(&o.text)).collect()
    }
    fn heard(&self, n: i64, wanted: &str) -> String {
        self.from_phones.iter().find(|(of, text)| *of == n && kind(text) == wanted).unwrap().1.clone()
    }
    /// A stranger's line sends this text. Whatever comes back is written down, and nobody answers it.
    fn stranger(&mut self, line: i64, text: String) {
        self.coach(|c| c.got(line, text.clone()));
    }
}

#[test]
fn a_whole_round_and_no_arrow_leaves_early() {
    let mut t = Table::drawing(5);
    assert!(t.at.digits.is_some() && t.phone_at.iter().all(|p| p.digits == t.at.digits && p.phones_in == Some(5)));
    (1..=4).for_each(|n| t.phone(n, |p| p.lock(draft(n))));
    t.phone(1, |p| p.reason(json!({ "word": "kettle", "basis": "chose-it" }).to_string()));
    assert_eq!(t.at.locked_count, 4);
    assert!(!t.from_phones.iter().any(|(_, text)| text.contains(".701") || kind(text) == "reason"), "an arrow or a reason left while seat 5 was drawing");
    assert!(t.phone_at.iter().all(|p| p.seats.is_none() && p.answers_json == "[]" && p.goals == CoachGoals::NotOpened));
    t.phone(5, |p| p.lock(draft(5)));
    for p in t.phones.iter().map(|p| p.tick().unwrap()) {
        assert_eq!((p.seats, p.own, p.fault), (Some(vec![SeatState::Answered; 5]), OwnArrow::Fine, None));
        assert_eq!(p.answers_json, t.at.answers_json);
        assert_eq!(p.goals, CoachGoals::Opened { goals_json: goals_as_written() });
    }
    assert_eq!(serde_json::from_str::<Vec<Value>>(&t.at.answers_json).unwrap().len(), 5);
    assert_eq!(t.at.reasons.len(), 1);
}
fn goals_as_written() -> String {
    r#"[{"who":"any","how":"ignore","grade":"best"}]"#.into()
}

#[test]
fn the_answer_to_a_join_goes_only_to_the_line_it_came_on() {
    let mut t = Table::drawing(5);
    let (copy, before) = (t.heard(2, "join"), t.to_phones.len());
    t.stranger(77, copy);
    assert_eq!(t.on(77, before), ["joined", "keys", "round"]);
    assert_eq!(t.to_phones.len(), before + 3, "somebody else got the answer too");
    // The same when joining was closed without this seat.
    let mut t = Table::joining(3);
    t.lose(3);
    t.coach(|c| c.close_joining());
    let (late, before) = (t.heard(3, "join"), t.to_phones.len());
    t.stranger(78, late);
    assert_eq!((t.on(78, before), t.to_phones.len()), (vec!["joined".into()], before + 1));
}

#[test]
fn a_copied_join_does_not_take_over_a_seat() {
    let mut t = Table::drawing(5);
    let copy = t.heard(2, "join");
    t.stranger(77, copy.clone());
    let before = t.to_phones.len();
    // It signs with a key of its own, and sends what another seat signed.
    let forged = json!({ "msg": serde_json::from_str::<Value>(&t.heard(2, "key")).unwrap()["msg"], "signature": "A".repeat(86) }).to_string();
    let other = t.heard(3, "key");
    for text in [forged, other] {
        t.stranger(77, text);
    }
    (1..=5).for_each(|n| t.phone(n, |p| p.lock(draft(n))));
    assert_eq!(t.on(77, before), [""; 0], "a line where nothing was signed got what is for the seat");
    assert_eq!(t.phone_at[1].seats, Some(vec![SeatState::Answered; 5]), "the real phone lost its line");
    // The real phone goes away. The copy is all that is left, and still gets no more than its answer.
    t.lose(2);
    let before = t.to_phones.len();
    t.stranger(77, copy);
    assert_eq!(t.on(77, before), ["joined", "keys", "round", "list", "all-signed", "opened", "coach-open"]);
    let before = t.to_phones.len();
    t.coach(|c| c.start_round(round("round-2"), goals()));
    assert_eq!(t.on(77, before), [""; 0]);
    assert_eq!(t.on(1, before), ["round"]);
}

#[test]
fn before_anything_is_signed_a_copied_join_does_not_push_the_phone_out() {
    let mut t = Table::joining(2);
    t.stranger(77, t.heard(2, "join"));
    t.coach(|c| c.close_joining());
    assert!(t.phone_at[1].digits.is_some(), "the real phone did not hear that joining was closed");
    let before = t.to_phones.len();
    t.coach(|c| c.start_round(round("round-1"), goals()));
    assert_eq!((t.on(2, before), t.on(77, before)), (vec!["round".to_string()], vec![]));
}

#[test]
fn copied_signed_messages_do_not_push_the_phone_out() {
    let mut t = Table::drawing(5);
    for text in [t.heard(2, "join"), t.heard(2, "key")] {
        t.stranger(77, text);
    }
    (1..=5).for_each(|n| t.phone(n, |p| p.lock(draft(n))));
    assert_eq!(t.phone_at[1].seats, Some(vec![SeatState::Answered; 5]));
    t.lose(77);
    assert_eq!(t.at.missing, [0; 0]);
}

#[test]
fn a_phone_that_comes_back_gets_what_it_missed_once_it_signs() {
    let mut t = Table::drawing(5);
    // Its old line looks alive. On the new one its `join` has arrived, and its key is still on the way.
    let (join, key, before) = (t.heard(2, "join"), t.heard(2, "key"), t.to_phones.len());
    t.line_of.remove(&2);
    t.stranger(12, join);
    for n in [1, 3, 4, 5] {
        t.phone(n, |p| p.lock(draft(n)));
    }
    t.now.store(30_000, SeqCst);
    t.phones_now.store(30_000, SeqCst);
    t.coach(|c| c.close_round());
    assert_eq!(t.on(12, before), ["joined", "keys", "round"]);
    let before = t.to_phones.len();
    t.stranger(12, key);
    assert_eq!(t.on(12, before), ["list"], "the list went out while its key was on the way");
    // The old line ends now. The seat still has one, so nobody calls it gone.
    t.lose(2);
    let before = t.to_phones.len();
    for n in [1, 3, 4, 5] {
        t.phone(n, |p| p.tick());
    }
    assert_eq!(t.on(12, before), [""; 0], "the coach still waits for seat 2 to sign");
    t.lose(12);
    assert_eq!(t.on(1, before), ["all-signed", "opened", "coach-open"], "now it is gone, and nobody waits");
}

#[test]
fn a_phone_that_drops_after_its_lock_opens_from_a_new_line() {
    let mut t = Table::drawing(5);
    t.phone(2, |p| p.lock(draft(2)));
    t.lose(2);
    for n in [1, 3, 4, 5] {
        t.phone(n, |p| p.lock(draft(n)));
    }
    t.connect(2, 12);
    assert_eq!(t.phone_at[1].seats.as_ref().map(|s| s[1]), Some(SeatState::OpenedLate));
    assert_eq!(t.at.seats.as_ref().map(|s| s[1]), Some(SeatState::OpenedLate));
}

#[test]
fn a_phone_waits_30_seconds_on_its_own_clock() {
    let mut t = Table::drawing(5);
    (1..=4).for_each(|n| t.phone(n, |p| p.lock(draft(n))));
    t.now.store(29_999, SeqCst);
    t.coach(|c| c.close_round());
    assert!(t.at.fault.as_ref().unwrap().contains("30 seconds"));
    // The coach's clock says it is time. The phones do not take her word for it.
    t.now.store(30_000, SeqCst);
    t.coach(|c| c.close_round());
    // A phone with no answer may send the same signature twice, so this counts phones.
    let signed = |t: &Table| (1..=5).filter(|n| t.from_phones.iter().any(|(of, text)| of == n && kind(text) == "list-signed")).count();
    for (time, wanted) in [(0, 0), (29_999, 0), (30_000, 5)] {
        t.phones_now.store(time, SeqCst);
        (1..=5).for_each(|n| t.phone(n, |p| p.tick()));
        assert_eq!(signed(&t), wanted, "at {time}");
    }
    assert_eq!(t.at.seats.as_ref().unwrap()[4], SeatState::NoAnswer);
}

#[test]
fn no_key_and_no_secret_is_ever_shown_to_the_app() {
    let mut t = Table::drawing(5);
    let mut seen = vec![];
    for n in 1..=5 {
        t.phone(n, |p| p.lock(draft(n)));
        seen.push(format!("{:?} {:?}", t.at, t.phone_at));
    }
    let seen = seen.concat();
    for tools in t.tools.iter().chain([&t.coach_tools]) {
        let (keys, randoms) = (tools.0.keys.lock().unwrap(), tools.0.randoms.lock().unwrap());
        assert_eq!(keys.len(), 1, "one key for each room");
        for bytes in keys.iter().chain(randoms.iter()) {
            assert!(!seen.contains(&nearby::base64url(bytes)), "a key or a secret is on a screen");
        }
        // The stored text has the secret of the lock, or the arrow could not open. The private key is in the key store and nowhere else.
        for (bytes, disk) in tools.0.private.lock().unwrap().iter().flat_map(|bytes| t.disks.iter().map(move |disk| (bytes, disk))) {
            let text = disk.text().unwrap();
            let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
            let list = format!("{bytes:?}");
            for form in [nearby::base64url(bytes), hex.to_uppercase(), hex, list.replace(' ', ""), list] {
                assert!(!text.contains(&form), "a private key is in the stored text");
            }
        }
    }
    // Before joining closes, nothing that was sent holds a key or a signature.
    let quiet = Table::joining(2);
    let key = nearby::base64url(&quiet.tools[0].0.keys.lock().unwrap()[0]);
    assert!(quiet.from_phones.iter().all(|(_, text)| !text.contains(&key) && !text.contains("signature")));
}

#[test]
fn every_lock_has_a_new_secret_and_every_room_a_new_key() {
    let mut t = Table::drawing(3);
    (1..=3).for_each(|n| t.phone(n, |p| p.lock(draft(n))));
    t.coach(|c| c.start_round(round("round-2"), goals()));
    (1..=3).for_each(|n| t.phone(n, |p| p.lock(draft(n))));
    let made = t.tools[0].0.randoms.lock().unwrap().clone();
    assert_eq!(made.len(), 2);
    assert_ne!(made[0], made[1]);
    let tools = Device::new(1);
    let invite = &t.coach.invites()[0];
    for _ in 0..2 {
        PhoneRoom::new(invite.clone(), Arc::new(tools.clone()), Arc::new(Disk::default())).unwrap().end().unwrap();
    }
    let keys = tools.0.keys.lock().unwrap();
    assert!(keys.len() == 2 && keys[0] != keys[1]);
}

#[test]
fn a_tool_that_fails_sends_nothing_and_closes_the_room() {
    fn broken(m: &Made) -> &AtomicBool {
        &m.broken
    }
    fn short(m: &Made) -> &AtomicBool {
        &m.short
    }
    for flag in [broken, short] {
        let t = Table::drawing(5);
        flag(&t.tools[0].0).store(true, SeqCst);
        assert!(matches!(t.phones[0].lock(draft(1)), Err(DuckError::ToolsFailed { .. })));
        assert!(matches!(t.phones[0].connected(), Err(DuckError::ToolsFailed { .. })));
        flag(&t.tools[0].0).store(false, SeqCst);
        assert!(matches!(t.phones[0].connected(), Err(DuckError::ToolsFailed { .. })), "what it knows may be wrong, so it stays closed");
        flag(&t.coach_tools.0).store(true, SeqCst);
        assert!(matches!(t.coach.start_round(round("round-2"), goals()), Err(DuckError::ToolsFailed { .. })));
        let t = Table::joining(2);
        flag(&t.coach_tools.0).store(true, SeqCst);
        assert!(matches!(t.coach.close_joining(), Err(DuckError::ToolsFailed { .. })), "a list went out with a signature that is not one");
        flag(&t.coach_tools.0).store(false, SeqCst);
        assert!(matches!(t.coach.close_joining(), Err(DuckError::ToolsFailed { .. })));
        let tools = Device::new(9);
        flag(&tools.0).store(true, SeqCst);
        assert!(matches!(CoachRoom::new(Arc::new(tools)), Err(DuckError::ToolsFailed { .. })));
    }
}

#[test]
fn text_that_is_not_ours_is_refused() {
    let tools = || Arc::new(Device::new(1));
    let room = CoachRoom::new(tools()).unwrap();
    let mut invite: Value = serde_json::from_str(&room.invites()[0]).unwrap();
    invite["roomKey"] = "short".into();
    for bad in ["https://example.com", "{}", &invite.to_string()] {
        let (tools, disk) = (tools(), Disk::default());
        assert_eq!(PhoneRoom::new(bad.into(), tools.clone(), Arc::new(disk.clone())).err(), Some(DuckError::BadInvite));
        assert!(tools.0.kept.lock().unwrap().is_empty() && disk.text().is_none(), "a bad code left something behind");
    }
    let phone = PhoneRoom::new(room.invites()[0].clone(), tools(), Arc::new(Disk::default())).unwrap();
    assert!(matches!(phone.lock("{}".into()), Err(DuckError::Unreadable { .. })));
    assert!(phone.lock(draft(1)).unwrap().fault.unwrap().contains("six digits"));
    assert!(phone.got("not json".into()).unwrap().send.is_empty());
    let server = ServerRoom::new(Some("code".into()), None);
    assert!(matches!(server.act(json!({ "type": "hello", "token": "x" }).to_string()), Err(DuckError::Unreadable { .. })));
    assert_eq!(server.opened().unwrap().send, [r#"{"type":"hello","seatCode":"code"}"#]);
}

/// One round for five phones. The app of phone 2 is closed at one step, and opens again as soon as the others are done with theirs.
fn round_with(close: Option<(usize, Closed)>) -> Table {
    let mut t = Table::joining(5);
    t.close = close;
    let mut line = 10;
    let mut act = |t: &mut Table, step: &dyn Fn(&mut Table)| {
        step(t);
        while std::mem::take(&mut t.away) {
            line += 1;
            t.coach(|c| c.lost(line - 1));
            t.coach(|c| c.lost(2));
            t.connect(2, line);
            // What was not stored never happened, so the player does it again. Done already, it changes nothing.
            if t.close.is_some_and(|(_, how)| how == Closed::BeforeStored) {
                step(t);
            }
        }
    };
    act(&mut t, &|t| t.phone(2, |p| p.tick()));
    act(&mut t, &|t| t.coach(|c| c.close_joining()));
    act(&mut t, &|t| (1..=5).for_each(|n| t.phone(n, |p| p.same_digits())));
    act(&mut t, &|t| t.coach(|c| c.start_round(round("round-1"), goals())));
    let drawn = |t: &Table| t.phone_at[1].drawing_json.as_ref().map(|d| serde_json::from_str::<protocol::Draft>(d).unwrap());
    let wanted: protocol::Draft = serde_json::from_str(&draft(2)).unwrap();
    act(&mut t, &|t| t.phone(2, |p| p.draw(draft(2))));
    assert_eq!(drawn(&t), Some(wanted.clone()), "the drawing is gone, {close:?}");
    for n in 1..=5 {
        act(&mut t, &|t| t.phone(n, |p| p.lock(draft(n))));
        assert_eq!(drawn(&t), Some(wanted.clone()), "the drawing is gone, {close:?}");
    }
    act(&mut t, &|t| (1..=5).for_each(|n| t.phone(n, |p| p.tick())));
    t
}

#[test]
fn an_app_closed_at_any_step_comes_back_and_signs_nothing_twice() {
    let steps = round_with(None).steps;
    assert!(steps > 12, "phone 2 took only {steps} steps");
    for how in [Closed::BeforeStored, Closed::BeforeSent] {
        for at in 1..=steps {
            let t = round_with(Some((at, how)));
            let state = &t.phone_at[1];
            let seat_2 = state.seats.as_ref().map(|s| s[1]);
            assert!(matches!(seat_2, Some(SeatState::Answered | SeatState::OpenedLate)), "{how:?} {at}: {seat_2:?} {:?}", state.fault);
            assert_eq!((state.own, state.warnings.len(), t.at.seats.as_ref().map(|s| s[1])), (OwnArrow::Fine, 0, seat_2), "{how:?} {at}");
            assert_eq!((&state.answers_json, state.locked), (&t.at.answers_json, true), "{how:?} {at}");
            assert_eq!(serde_json::from_str::<Vec<Value>>(&t.at.answers_json).unwrap().len(), 5, "{how:?} {at}");
            // What left the phone: one lock and one signature on one list, however often they were sent.
            for wanted in ["commit", "list-signed"] {
                let mut sent: Vec<_> = t.from_phones.iter().filter(|(n, text)| *n == 2 && kind(text) == wanted).map(|(_, text)| text).collect();
                sent.dedup();
                assert_eq!(sent.len(), 1, "{how:?} {at}: two different {wanted}");
            }
            if how == Closed::BeforeSent {
                let mut signed = t.tools[1].signed(b"");
                let count = signed.len();
                signed.sort();
                signed.dedup();
                assert_eq!(signed.len(), count, "{at}: the same bytes were signed twice");
                assert_eq!((t.tools[1].signed(b"duck-lock-1").len(), t.tools[1].signed(b"duck-list-1").len()), (1, 1), "{at}");
            }
        }
    }
}

#[test]
fn a_state_that_cannot_be_stored_sends_nothing_and_stops_the_room() {
    let mut t = Table::drawing(3);
    let before = t.disks[0].text();
    t.disks[0].fail(true);
    assert_eq!(t.phones[0].lock(draft(1)).err(), Some(DuckError::NotSaved { why: "the disk is full".into() }));
    assert_eq!(t.disks[0].text(), before);
    t.disks[0].fail(false);
    // The core in this room holds a lock that nobody stored, so it may not go on.
    assert!(matches!(t.phones[0].connected(), Err(DuckError::NotSaved { .. })));
    t.phones[0] = t.reopened(1).unwrap();
    t.phone(1, |p| p.lock(draft(1).replace("21.701", "22.701")));
    assert!(t.phone_at[0].locked && t.at.locked_count == 1, "what never left does not count, so another arrow is fine");

    // The same at the very start: no room, and no key left behind.
    let (tools, disk) = (Device::new(9), Disk::default());
    disk.fail(true);
    let made = PhoneRoom::new(t.coach.invites()[4].clone(), Arc::new(tools.clone()), Arc::new(disk));
    assert!(matches!(made.err(), Some(DuckError::NotSaved { .. })) && tools.0.kept.lock().unwrap().is_empty());
}

#[test]
fn a_join_that_fails_never_takes_the_key_that_was_there() {
    let mut t = Table::drawing(3);
    t.phone(1, |p| p.lock(draft(1)));
    let (text, lock) = (t.disks[0].text(), t.heard(1, "commit"));
    let join = |t: &Table| PhoneRoom::new(t.coach.invites()[0].clone(), Arc::new(t.tools[0].clone()), Arc::new(t.disks[0].clone())).err();
    t.disks[0].fail(true);
    assert!(join(&t).is_some());
    t.disks[0].fail(false);
    t.tools[0].0.broken.store(true, SeqCst);
    assert!(join(&t).is_some());
    t.tools[0].0.broken.store(false, SeqCst);
    t.phones[0] = t.reopened(1).expect("the key of the saved room is gone");
    t.lose(1);
    t.connect(1, 11);
    assert!(t.phone_at[0].locked && t.from_phones.last() == Some(&(1, lock)));
    // With a disk that works, joining would put an empty room in the place of the lock.
    assert_eq!(join(&t), Some(DuckError::AlreadyJoined));
    assert_eq!((t.disks[0].text(), t.tools[0].0.keys.lock().unwrap().len()), (text, 1));
}

#[test]
fn a_state_for_another_room_or_seat_and_a_damaged_one_are_refused() {
    let mut t = Table::drawing(3);
    t.phone(1, |p| p.lock(draft(1)));
    let (text, disk) = (t.disks[0].text().unwrap(), Arc::new(t.disks[0].clone()));
    let back = |invite: &str, state: &str, tools: &Device| PhoneRoom::come_back(invite.into(), state.into(), Arc::new(tools.clone()), disk.clone()).err();
    let why = |why| Some(DuckError::CannotComeBack { why });
    let invites = t.coach.invites();
    assert_eq!(back(&invites[0], &text, &t.tools[0]), None);
    let other = CoachRoom::new(Arc::new(Device::new(200))).unwrap();
    assert_eq!(back(&other.invites()[0], &text, &t.tools[0]), why(Unusable::OtherRoom));
    assert_eq!(back(&invites[1], &text, &t.tools[0]), why(Unusable::OtherSeat));
    assert_eq!(back(&invites[0], &text[..text.len() - 9], &t.tools[0]), why(Unusable::Damaged));
    assert_eq!(back(&invites[0], &text.replacen("701", "702", 1), &t.tools[0]), why(Unusable::Damaged));
    assert_eq!(back(&invites[0], &text, &t.tools[2]), why(Unusable::KeyGone), "another phone does not have the key");
    assert_eq!(back("not ours", &text, &t.tools[0]), Some(DuckError::BadInvite));
    t.tools[0].0.broken.store(true, SeqCst);
    assert!(matches!(back(&invites[0], &text, &t.tools[0]), Some(DuckError::ToolsFailed { .. })), "a broken phone is not a damaged text");
    assert_eq!(t.disks[0].text(), Some(text), "a refusal throws nothing away");
}

#[test]
fn when_the_room_ends_nothing_is_left_and_no_old_copy_comes_back() {
    let mut t = Table::drawing(3);
    t.phone(1, |p| p.lock(draft(1)));
    let copy = t.disks[0].text().unwrap();
    // Two rooms on one phone have a key each, so leaving one does not touch the other.
    let other = CoachRoom::new(Arc::new(Device::new(200))).unwrap();
    let other = PhoneRoom::new(other.invites()[0].clone(), Arc::new(t.tools[0].clone()), Arc::new(Disk::default())).unwrap();
    assert_eq!(t.tools[0].0.kept.lock().unwrap().len(), 2);
    t.disks[0].fail(true);
    assert!(matches!(t.phones[0].end(), Err(DuckError::NotSaved { .. })));
    t.disks[0].fail(false);
    assert_eq!(t.phones[0].connected().err(), Some(DuckError::RoomOver), "half ended is ended");
    t.phones[0].end().unwrap();
    assert_eq!((t.disks[0].text(), t.tools[0].0.kept.lock().unwrap().len()), (None, 1));
    assert!(other.connected().is_ok());
    let back = PhoneRoom::come_back(t.coach.invites()[0].clone(), copy, Arc::new(t.tools[0].clone()), Arc::new(t.disks[0].clone()));
    assert_eq!(back.err(), Some(DuckError::CannotComeBack { why: Unusable::KeyGone }));
}

/// What the app does when it opens, as in the two examples. A room that cannot come back is forgotten, and the phone joins again.
fn opened_again(t: &Table, n: i64) -> PhoneRoom {
    let i = n as usize - 1;
    if t.disks[i].text().is_some() {
        match t.reopened(n) {
            Err(DuckError::CannotComeBack { why: Unusable::KeyGone }) => {}
            back => return back.unwrap(),
        }
    }
    let (invite, tools, disk, now) = (t.coach.invites()[i].clone(), Arc::new(t.tools[i].clone()), Arc::new(t.disks[i].clone()), t.phones_now.clone());
    forget_room(invite.clone(), tools.clone(), disk.clone()).unwrap();
    assert!(disk.text().is_none() && tools.0.kept.lock().unwrap().is_empty());
    PhoneRoom::with_clock(invite, tools, disk, Box::new(move || now.load(SeqCst))).expect("it cannot join again")
}

#[test]
fn an_app_closed_halfway_through_leaving_can_start_again() {
    let mut t = Table::drawing(3);
    t.phone(1, |p| p.lock(draft(1)));
    let kept = |t: &Table| t.tools[0].0.kept.lock().unwrap().len();
    // The text cannot be cleared: the key is still there, so nothing is lost, and the room comes back whole.
    t.disks[0].fail(true);
    assert!(matches!(t.phones[0].end(), Err(DuckError::NotSaved { .. })));
    t.disks[0].fail(false);
    assert_eq!(kept(&t), 1, "the key went first");
    t.phones[0] = t.reopened(1).unwrap();
    // The text is cleared, and the app is closed before the key is forgotten.
    t.tools[0].0.broken.store(true, SeqCst);
    assert!(matches!(t.phones[0].end(), Err(DuckError::ToolsFailed { .. })));
    t.tools[0].0.broken.store(false, SeqCst);
    assert_eq!((t.disks[0].text(), kept(&t)), (None, 1), "the text goes first");
    opened_again(&t, 1).end().unwrap();
    assert_eq!((t.disks[0].text(), kept(&t)), (None, 0));
}

/// Phone 1 loses its key or its text at some moment, and starts again with what is left.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Lost {
    Key,
    Text,
}
#[test]
fn a_phone_that_starts_again_never_signs_a_second_lock_or_list_in_that_room() {
    type Step = fn(&mut Table);
    let steps: [Step; 6] = [
        |t| t.coach(|c| c.close_joining()),
        |t| (1..=3).for_each(|n| t.phone(n, |p| p.same_digits())),
        |t| t.coach(|c| c.start_round(round("round-1"), goals())),
        |t| t.phone(1, |p| p.lock(draft(1))),
        |t| (2..=3).for_each(|n| t.phone(n, |p| p.lock(draft(n)))),
        |t| {
            // Whoever is missing, everyone else goes on after 30 seconds.
            t.now.fetch_add(30_000, SeqCst);
            t.phones_now.fetch_add(30_000, SeqCst);
            t.coach(|c| c.close_round());
            (1..=3).for_each(|n| t.phone(n, |p| p.tick()));
            // Two signatures are too few to open alone, so the players tap.
            (2..=3).for_each(|n| t.phone(n, |p| p.open_anyway()));
            t.coach(|c| c.go_on());
        },
    ];
    let labels: [&[u8]; 2] = [b"duck-lock-1", b"duck-list-1"];
    for lost in [Lost::Key, Lost::Text] {
        for at in 0..=steps.len() {
            let mut t = Table::joining(3);
            steps[..at].iter().for_each(|step| step(&mut t));
            let signed = |t: &Table| labels.map(|label| t.tools[0].signed(label).len());
            let before = signed(&t);
            assert_eq!(before, [usize::from(at > 3), usize::from(at > 4)], "{at}");
            match lost {
                Lost::Key => t.tools[0].0.kept.lock().unwrap().clear(),
                Lost::Text => t.disks[0].clear().unwrap(),
            }
            t.phones[0] = opened_again(&t, 1);
            t.lose(1);
            t.connect(1, 11);
            assert!(t.at.fault.is_some(), "{lost:?} {at}: the coach's device took another key for a seat");
            // The whole round again, and one more, with another arrow.
            t.phone(1, |p| p.same_digits());
            t.phone(1, |p| p.lock(draft(7)));
            steps.iter().for_each(|step| step(&mut t));
            t.coach(|c| c.start_round(round("round-2"), goals()));
            assert_eq!(t.at.fault, None, "{lost:?} {at}: the others cannot go on");
            steps[3..].iter().for_each(|step| step(&mut t));
            assert_eq!(signed(&t), before, "{lost:?} {at}: it signed again in the same room");
            assert!(!t.phone_at[0].locked && t.phone_at[0].digits.is_none(), "{lost:?} {at}");
            assert_eq!(t.at.seats.as_ref().unwrap()[1..3], [SeatState::Answered; 2], "{lost:?} {at}");
        }
    }
}

#[test]
fn a_phone_that_never_reached_the_coach_starts_again_and_plays_with_one_lock() {
    for lost in [Lost::Key, Lost::Text] {
        let mut t = Table::joining(2);
        let (tools, disk) = (Device::new(3), Disk::default());
        PhoneRoom::new(t.coach.invites()[2].clone(), Arc::new(tools.clone()), Arc::new(disk.clone())).unwrap();
        match lost {
            Lost::Key => tools.0.kept.lock().unwrap().clear(),
            Lost::Text => disk.clear().unwrap(),
        }
        t.tools.push(tools);
        t.disks.push(disk);
        let room = opened_again(&t, 3);
        t.phone_at.push(room.tick().unwrap());
        t.phones.push(room);
        t.connect(3, 3);
        t.coach(|c| c.close_joining());
        (1..=3).for_each(|n| t.phone(n, |p| p.same_digits()));
        t.coach(|c| c.start_round(round("round-1"), goals()));
        (1..=3).for_each(|n| t.phone(n, |p| p.lock(draft(n))));
        assert_eq!(t.at.seats.as_ref().unwrap()[2], SeatState::Answered, "{lost:?}");
        assert_eq!((t.tools[2].signed(b"duck-lock-1").len(), t.tools[2].signed(b"duck-list-1").len()), (1, 1), "{lost:?}");
    }
}
