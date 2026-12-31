//! Reading is as strict as contracts/src/parse.ts: an extra field, a missing field or a number out of range is refused.
use serde::de::{Deserializer, Error};
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Constants {
    max_points: usize,
    max_coordinate: f64,
}
static CONSTANTS: LazyLock<Constants> = LazyLock::new(|| serde_json::from_str(include_str!("../../../contracts/constants.json")).expect("constants.json"));

/// Reads a message from the room. The error says what is wrong.
pub fn parse_server_msg(json: &str) -> Result<ServerMsg, String> {
    let msg: ServerMsg = serde_json::from_str(json).map_err(|e| e.to_string())?;
    match &msg {
        ServerMsg::View { view } if !holds_are_whole(view) => Err("a player who holds sends only the starting dot, and leaves at 0".into()),
        _ => Ok(msg),
    }
}

/// Reads a message between devices in a room with no server.
pub fn parse_nearby_msg(json: &str) -> Result<NearbyMsg, String> {
    let msg: NearbyMsg = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let whole = match &msg {
        NearbyMsg::Open { draft, .. } => hold_is_whole(draft.hold, &draft.path, draft.leave_at),
        NearbyMsg::Opened { arrows, .. } => arrows.0.iter().all(|a| hold_is_whole(a.answer.hold, &a.answer.path, a.answer.leave_at)),
        _ => true,
    };
    if whole { Ok(msg) } else { Err("a player who holds sends only the starting dot, and leaves at 0".into()) }
}
pub fn encode_nearby_msg(msg: &NearbyMsg) -> String {
    serde_json::to_string(msg).expect("a message is always JSON")
}

/// Writes a message for the room. The room checks every limit itself.
pub fn encode_client_msg(msg: &ClientMsg) -> String {
    serde_json::to_string(msg).expect("a message is always JSON")
}

/// The one rule that needs more than one field: holding means one point and no leave time.
fn hold_is_whole(hold: bool, path: &[Point], leave_at: f64) -> bool {
    !hold || (path.len() == 1 && leave_at == 0.0)
}
fn holds_are_whole(view: &View) -> bool {
    let whole = hold_is_whole;
    let answer = |a: &Answer| whole(a.hold, &a.path, a.leave_at);
    let shown = |s: &Shown| s.answers.0.iter().all(answer);
    match view {
        View::Writing { before, .. } => before.iter().all(shown),
        View::Drawing { mine, .. } => mine.iter().all(answer),
        View::Revealed { now, before, control } => shown(now) && before.iter().chain(control).all(shown),
        View::Guessing { my_guess, .. } => my_guess.iter().all(|d| whole(d.hold, &d.path, d.leave_at)),
        _ => true,
    }
}

// Checks for one field, each used as `deserialize_with`.
fn within<'de, D: Deserializer<'de>>(d: D, low: f64, high: f64) -> Result<f64, D::Error> {
    let n = f64::deserialize(d)?;
    if (low..=high).contains(&n) { Ok(n) } else { Err(D::Error::custom(format!("must be from {low} to {high}"))) }
}
fn metres<'de, D: Deserializer<'de>>(d: D) -> Result<f64, D::Error> {
    within(d, -CONSTANTS.max_coordinate, CONSTANTS.max_coordinate)
}
fn seconds<'de, D: Deserializer<'de>>(d: D) -> Result<f64, D::Error> {
    within(d, 0.0, 600.0)
}
fn positive<'de, D: Deserializer<'de>>(d: D) -> Result<f64, D::Error> {
    within(d, 0.0, f64::MAX)
}
fn share<'de, D: Deserializer<'de>>(d: D) -> Result<f64, D::Error> {
    within(d, 0.0, 1.0)
}
fn range<'de, D: Deserializer<'de>>(d: D) -> Result<[f64; 2], D::Error> {
    let both = <[f64; 2]>::deserialize(d)?;
    if both.iter().all(|n| (0.0..=1.0).contains(n)) { Ok(both) } else { Err(D::Error::custom("must be from 0 to 1")) }
}
fn level<'de, D: Deserializer<'de>>(d: D) -> Result<i8, D::Error> {
    let n = i8::deserialize(d)?;
    if (-9..=9).contains(&n) { Ok(n) } else { Err(D::Error::custom("must be from -9 to 9")) }
}
fn up_to_five<'de, D: Deserializer<'de>>(d: D) -> Result<u8, D::Error> {
    let n = u8::deserialize(d)?;
    if n <= 5 { Ok(n) } else { Err(D::Error::custom("must be from 0 to 5")) }
}
fn one<'de, D: Deserializer<'de>>(d: D) -> Result<u8, D::Error> {
    let n = u8::deserialize(d)?;
    if n == 1 { Ok(n) } else { Err(D::Error::custom("must be 1")) }
}
/// 1 to 140 letters, counted and trimmed the way JavaScript does it.
fn label<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    let text = String::deserialize(d)?;
    let blank = text.chars().all(|c| c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}'));
    if !blank && text.encode_utf16().count() <= 140 { Ok(text) } else { Err(D::Error::custom("must be 1 to 140 letters")) }
}
fn yes<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    if bool::deserialize(d)? { Ok(true) } else { Err(D::Error::custom("must be true, or left out")) }
}
fn path<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Point>, D::Error> {
    let points = Vec::deserialize(d)?;
    if points.len() <= CONSTANTS.max_points { Ok(points) } else { Err(D::Error::custom("has too many points")) }
}
/// The field may be left out. When it is there, it must say something, so null is refused.
fn said<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}
fn stroke<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Vec<f64>>, D::Error> {
    let times = Vec::<f64>::deserialize(d)?;
    if times.len() <= CONSTANTS.max_points && times.iter().all(|&t| t >= 0.0) { Ok(Some(times)) } else { Err(D::Error::custom("is not a list of times")) }
}
fn early_only<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<RoundBox>, D::Error> {
    let boxes = Vec::<RoundBox>::deserialize(d)?;
    if boxes.iter().all(|b| b.part == Part::Early) { Ok(boxes) } else { Err(D::Error::custom("must be early before the reveal")) }
}
/// Null is fine, but leaving the field out is not. Without this, serde takes both for null.
fn or_null<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    Option::deserialize(d)
}

/// 1 to 5.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(try_from = "u8", into = "u8")]
pub struct Seat(u8);
impl TryFrom<u8> for Seat {
    type Error = &'static str;
    fn try_from(n: u8) -> Result<Self, Self::Error> {
        if (1..=5).contains(&n) { Ok(Self(n)) } else { Err("a seat is from 1 to 5") }
    }
}
impl From<Seat> for u8 {
    fn from(seat: Seat) -> u8 {
        seat.0
    }
}

/// One for each player at most.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(try_from = "Vec<T>", bound(deserialize = "T: Deserialize<'de>"))]
pub struct Five<T>(pub Vec<T>);
impl<T> TryFrom<Vec<T>> for Five<T> {
    type Error = &'static str;
    fn try_from(list: Vec<T>) -> Result<Self, Self::Error> {
        if list.len() <= 5 { Ok(Self(list)) } else { Err("has more than 5") }
    }
}

macro_rules! choices {
    ($($name:ident { $($(#[$note:meta])* $choice:ident),* })*) => {$(
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(rename_all = "kebab-case")]
        pub enum $name { $($(#[$note])* $choice),* }
    )*};
}
macro_rules! shapes {
    ($($name:ident { $($(#[$note:meta])* $field:ident: $kind:ty),* $(,)? })*) => {$(
        #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        pub struct $name { $($(#[$note])* pub $field: $kind),* }
    )*};
}
/// Two shapes that start with the same fields.
macro_rules! pair {
    ({ $($shared:tt)* } $a:ident { $($more_a:tt)* } $b:ident { $($more_b:tt)* }) => {
        shapes! { $a { $($shared)* $($more_a)* } $b { $($shared)* $($more_b)* } }
    };
}

choices! {
    Side { Attack, Defence }
    Quality { #[serde(rename = "5hz")] FiveHz, #[serde(rename = "1hz")] OneHz }
    Floor { Footsteps, Hand }
    Part { Early, Later }
    Window { Buy, #[serde(rename = "s0to20")] S0to20, #[serde(rename = "s20to40")] S20to40, After }
    Roster { SameFive, Changed, Unknown }
    HabitState { Alive, Unclear, Dead }
    Who { One, Any }
    How { ClearWithAbility, GoAround, Ignore }
    Grade { Best, Fine }
    Basis { TookItThisWay, ChoseIt }
    Feel { Sure, Guessing }
    Owner { Nobody, One, Many }
    Kind { First, NewWords, SameWords }
    SeatState { Answered, NoAnswer, LockedNotOpened, OpenedLate, DidNotMatch, Refused }
    Watcher { Coach, Screen }
    Unsure { Unsure }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Role {
    Player(Seat),
    Watcher(Watcher),
}

/// Who the coach says cleared the spot. An empty list means nobody.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum CoachReading {
    Seats(EachOnce),
    Unsure(Unsure),
}
/// Up to five seats, and none of them twice.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(try_from = "Vec<Seat>")]
pub struct EachOnce(pub Vec<Seat>);
impl TryFrom<Vec<Seat>> for EachOnce {
    type Error = &'static str;
    fn try_from(seats: Vec<Seat>) -> Result<Self, Self::Error> {
        if seats.iter().enumerate().all(|(i, seat)| !seats[..i].contains(seat)) { Ok(Self(seats)) } else { Err("names a seat twice") }
    }
}

shapes! {
    Point { #[serde(deserialize_with = "metres")] x: f64, #[serde(deserialize_with = "metres")] y: f64 }
    Cell { x: f64, y: f64, #[serde(deserialize_with = "level")] level: i8, count: u64 }
    Stamp { #[serde(deserialize_with = "label")] ability: String, #[serde(deserialize_with = "share")] at: f64 }
    Reason { #[serde(deserialize_with = "label")] word: String, basis: Basis, #[serde(default, deserialize_with = "said", skip_serializing_if = "Option::is_none")] feel: Option<Feel> }
    FeelCount { #[serde(deserialize_with = "up_to_five")] sure: u8, #[serde(deserialize_with = "up_to_five")] guessing: u8 }
    Goal { who: Who, how: How, grade: Grade }
    Count { hits: u64, rounds: u64, series: u64, from: String, to: String }
    RoundBox {
        hit: bool, part: Part, r#match: String, #[serde(deserialize_with = "or_null")] date: Option<String>,
        #[serde(deserialize_with = "or_null")] round_number: Option<u64>, #[serde(deserialize_with = "or_null")] stood: Option<Point>,
        event: String, patch: String, #[serde(deserialize_with = "or_null")] opponent: Option<String>, agent: String,
        #[serde(deserialize_with = "or_null")] weapon: Option<String>, comp: Vec<String>, #[serde(deserialize_with = "or_null")] window: Option<Window>,
    }
    Timing { buy: u64, s0to20: u64, s20to40: u64, after: u64 }
    ByEye { confirmed: u64, watched: u64 }
    ScenePlayer {
        #[serde(deserialize_with = "or_null")] seat: Option<Seat>, agent: String, ours: bool, x: f64, y: f64,
        #[serde(deserialize_with = "level")] level: i8, #[serde(deserialize_with = "positive")] age_seconds: f64,
    }
    PublicScene {
        #[serde(deserialize_with = "one")] schema: u8, made_up: bool, id: String, map: String, side: Side,
        #[serde(deserialize_with = "positive")] freeze_second: f64, quality: Quality, floor: Floor, players: Vec<ScenePlayer>,
    }
    Notes { habit_id: String, text: String, early: Count, spot: Vec<Point>, #[serde(deserialize_with = "level")] spot_level: i8 }
    Arrival { seat: Seat, #[serde(deserialize_with = "arrival")] at: Option<f64>, cleared: bool }
    Reading {
        owner: Owner, seats: Five<Seat>, used_ability: Five<Seat>, arrivals: Five<Arrival>, groups: Five<Five<Seat>>,
        #[serde(deserialize_with = "positive")] uncovered_for: f64, goals_met: Vec<bool>, sure: bool,
    }
    Card { who: String, with_what: String, when: String, skip_if: String, left_open: bool, early: Count, later: Count, others: Count }
    SeatStatus { seat: Seat, state: SeatState }
    SeatReason { seat: Seat, reason: Reason }
    LobbySeat { seat: Seat, joined: bool, #[serde(deserialize_with = "or_null")] code: Option<String> }
}
impl Copy for Point {}
fn arrival<'de, D: Deserializer<'de>>(d: D) -> Result<Option<f64>, D::Error> {
    match Option::<f64>::deserialize(d)? {
        Some(at) if at < 0.0 => Err(D::Error::custom("must be 0 or more")),
        at => Ok(at),
    }
}

pair! {
    {
        #[serde(deserialize_with = "path")] path: Vec<Point>, #[serde(deserialize_with = "seconds")] leave_at: f64,
        #[serde(deserialize_with = "or_null")] stamp: Option<Stamp>, #[serde(deserialize_with = "level")] end_level: i8,
        #[serde(default, deserialize_with = "stroke", skip_serializing_if = "Option::is_none")] stroke_ms: Option<Vec<f64>>,
        #[serde(default, deserialize_with = "yes", skip_serializing_if = "std::ops::Not::not")] hold: bool,
    }
    Draft {}
    Answer { seat: Seat, round_id: String }
}
pair! {
    {
        id: String, team: String, map: String, side: Side, agent: String, ability: String, patch: String, early: Count,
        spot: Vec<Point>, #[serde(deserialize_with = "level")] spot_level: i8, cells: Vec<Cell>, others: Count,
        #[serde(deserialize_with = "range")] range: [f64; 2], timing: Timing, thin: bool, quality: Quality, roster: Roster, by_eye: ByEye,
    }
    HabitEarly { #[serde(deserialize_with = "early_only")] boxes: Vec<RoundBox> }
    Habit { boxes: Vec<RoundBox>, later: Count, state: HabitState }
}
pair! {
    {
        id: String, scene: PublicScene, #[serde(deserialize_with = "positive")] round_ends_at: f64, notes: Notes,
        wording: String, seal_hash: String, sealed_at: String,
    }
    Round {}
    Shown {
        kind: Kind, answers: Five<Answer>, seats: [SeatStatus; 5], goals: Vec<Goal>, salt: String,
        #[serde(deserialize_with = "positive")] entry_at: f64, reading: Reading, habit: Habit, reasons: Five<SeatReason>,
        #[serde(default, deserialize_with = "said", skip_serializing_if = "Option::is_none")] coach_reading: Option<CoachReading>,
        #[serde(default, deserialize_with = "said", skip_serializing_if = "Option::is_none")] feel_count: Option<FeelCount>,
    }
}

#[allow(clippy::large_enum_variant)] // one view is held at a time
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "phase", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum View {
    Lobby {
        seats: [LobbySeat; 5],
        #[serde(deserialize_with = "or_null")]
        habits: Option<Vec<HabitEarly>>,
    },
    WaitingForCoach {},
    Writing {
        round_id: String,
        scene: PublicScene,
        notes: Notes,
        habit: HabitEarly,
        #[serde(deserialize_with = "or_null")]
        before: Option<Shown>,
        #[serde(default, deserialize_with = "said", skip_serializing_if = "Option::is_none")]
        seats: Option<Five<Seat>>,
        #[serde(default, deserialize_with = "said", skip_serializing_if = "Option::is_none")]
        habits: Option<Vec<HabitEarly>>,
    },
    Drawing {
        round: Round,
        #[serde(deserialize_with = "or_null")]
        mine: Option<Answer>,
        #[serde(deserialize_with = "or_null")]
        my_reason: Option<Reason>,
    },
    CoachWaiting {
        round: Round,
        #[serde(deserialize_with = "up_to_five")]
        locked_count: u8,
        #[serde(deserialize_with = "up_to_five")]
        reason_count: u8,
        reveal_from: String,
        goals: Vec<Goal>,
        habit: HabitEarly,
    },
    Revealed {
        now: Shown,
        #[serde(deserialize_with = "or_null")]
        before: Option<Shown>,
        #[serde(deserialize_with = "or_null")]
        control: Option<Shown>,
    },
    Guessing {
        round: Round,
        about_seat: Seat,
        #[serde(deserialize_with = "or_null")]
        my_guess: Option<Draft>,
    },
    Finished {
        line: String,
        card: Card,
        #[serde(deserialize_with = "or_null")]
        mine: Option<String>,
    },
}

#[allow(clippy::large_enum_variant)]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum ServerMsg {
    Welcome { role: Role, token: String },
    View { view: View },
    Refused { field: String, why: String, fix: String },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged, rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum Hello {
    Seat { seat_code: String },
    Key { token: String },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum ClientMsg {
    Hello(Hello),
    Pick {
        habit_id: String,
    },
    Lock {
        round_id: String,
        draft: Draft,
    },
    Seal {
        round_id: String,
        wording: String,
        goals: Vec<Goal>,
    },
    Reveal {
        round_id: String,
    },
    Reason {
        round_id: String,
        reason: Reason,
    },
    Next {
        round_id: String,
    },
    Guess {
        round_id: String,
        about_seat: Seat,
        draft: Draft,
    },
    SkipGuess {
        round_id: String,
    },
    /// Null takes the correction away.
    CoachReading {
        round_id: String,
        #[serde(deserialize_with = "or_null")]
        coach_reading: Option<CoachReading>,
    },
    Finish {
        round_id: String,
        who: String,
        with_what: String,
        when: String,
        skip_if: String,
        left_open: bool,
    },
}

shapes! {
    // `late` means the others had been shown before this one came.
    OpenedArrow { answer: Answer, secret: String, late: bool }
}
/// One place for each seat, seat 1 first. Nothing means an empty seat, no answer or no signature.
pub type Places = [Option<String>; 5];

/// Between the coach's device and the phones, in a room with no server.
#[allow(clippy::large_enum_variant)]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum NearbyMsg {
    Join { seat_code: String, key_hash: String },
    Joined { key_hashes: Places },
    Key { seat: Seat, phone_key: String },
    Keys { phone_keys: Places },
    Round { round: Round },
    Commit { round_id: String, seat: Seat, hash: String, signature: String },
    List { round_id: String, hashes: Places, signatures: Places },
    ListSigned { round_id: String, seat: Seat, signature: String },
    AllSigned { round_id: String, signatures: Places },
    Open { round_id: String, seat: Seat, draft: Draft, secret: String },
    Reason { round_id: String, seat: Seat, reason: Reason },
    Opened { round_id: String, arrows: Five<OpenedArrow> },
    CoachOpen { round_id: String, goals: Vec<Goal>, salt: String },
}
