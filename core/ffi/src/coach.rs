use crate::lines::Lines;
use crate::tools::{Bound, Clock, DeviceTools, clock};
use crate::{DuckError, RefusedArrow, SeatState, five, hold, number, read, refused, write};
use nearby::{Coach, CoachEvent, Invite, base64url};
use protocol::Seat;
use std::sync::{Arc, Mutex};

/// Send this text on this line, now.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct Outgoing {
    pub line: i64,
    pub text: String,
}
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct SeatReason {
    pub seat: i32,
    pub reason_json: String,
}

/// Everything the coach's screen may show, after each step.
#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct CoachState {
    pub phones_in: i32,
    /// Before joining is closed: who joined and left. After it: whose key has not come, so there are no digits yet.
    pub missing: Vec<i32>,
    /// Read these aloud. Nothing until joining is closed and every phone answered.
    pub digits: Option<String>,
    pub locked_count: i32,
    /// Seat 1 first. Nothing until the arrows are shown.
    pub seats: Option<Vec<SeatState>>,
    /// A list of the contract's `Answer`, only arrows that match and that a player could run.
    pub answers_json: String,
    pub refused: Vec<RefusedArrow>,
    pub reasons: Vec<SeatReason>,
    /// What was refused just now, and what to do.
    pub fault: Option<String>,
    /// Send all of these, in this order. They are given once.
    pub send: Vec<Outgoing>,
}

/// The coach's device in a room with no server.
///
/// A line is one connection to one phone. The app gives each new connection a new number, and never the number of an old one.
#[derive(uniffi::Object)]
pub struct CoachRoom {
    invites: Vec<String>,
    held: Mutex<Held>,
}
struct Held {
    coach: Coach<Bound>,
    lines: Lines,
    tools: Bound,
    clock: Clock,
}

#[uniffi::export]
impl CoachRoom {
    /// A new room, with a new key and new codes.
    #[uniffi::constructor]
    pub fn new(tools: Arc<dyn DeviceTools>) -> Result<Self, DuckError> {
        Self::with_clock(tools, clock())
    }

    /// The text for each seat's code on the coach's screen, seat 1 first. Show them one at a time.
    pub fn invites(&self) -> Vec<String> {
        self.invites.clone()
    }

    /// A phone sent this on this line.
    pub fn got(&self, line: i64, text: String) -> Result<CoachState, DuckError> {
        self.step(Some(line), CoachEvent::Got(text))
    }

    /// This connection is gone.
    pub fn lost(&self, line: i64) -> Result<CoachState, DuckError> {
        let mut held = hold(&self.held)?;
        let mut send = vec![];
        for seat in held.lines.lost(line) {
            send.extend(held.apply(None, CoachEvent::Dropped(seat))?.send);
        }
        // With no seat to report, this still gives the screen its state.
        let mut state = held.look()?;
        state.send.splice(0..0, send);
        Ok(state)
    }

    /// Nobody can join after this.
    pub fn close_joining(&self) -> Result<CoachState, DuckError> {
        self.step(None, CoachEvent::CloseJoining)
    }

    /// `round_json` is the contract's `Round`. The core makes the seal, so `sealHash` can be any text. `goals_json` is a list of `Goal`.
    pub fn start_round(&self, round_json: String, goals_json: String) -> Result<CoachState, DuckError> {
        let (round, goals) = (read(&round_json)?, read(&goals_json)?);
        let mut held = hold(&self.held)?;
        let salt = held.tools.secret()?;
        held.apply(None, CoachEvent::StartRound { round, goals, salt })
    }

    /// Stop waiting for answers. Refused until 30 seconds have passed, unless everyone has locked.
    pub fn close_round(&self) -> Result<CoachState, DuckError> {
        self.step(None, CoachEvent::CloseRound)
    }

    /// Stop waiting for phones that do not sign or do not open.
    pub fn go_on(&self) -> Result<CoachState, DuckError> {
        self.step(None, CoachEvent::GoOn)
    }
}

impl CoachRoom {
    /// For tests, which cannot wait 30 seconds. An app has no way to reach this.
    #[doc(hidden)]
    pub fn with_clock(tools: Arc<dyn DeviceTools>, clock: Clock) -> Result<Self, DuckError> {
        let (tools, key) = Bound::new(tools)?;
        let room = tools.secret()?;
        let codes = [tools.secret()?, tools.secret()?, tools.secret()?, tools.secret()?, tools.secret()?];
        let invites = (1..=5).filter_map(|n| Seat::try_from(n).ok()).zip(&codes);
        let invites = invites.map(|(seat, code)| write(&Invite { room: room.clone(), room_key: base64url(&key), seat, seat_code: code.clone() })).collect();
        let coach = Coach::new(room, &key, codes, tools.clone());
        Ok(Self { invites, held: Mutex::new(Held { coach, lines: Lines::default(), tools, clock }) })
    }
    fn step(&self, line: Option<i64>, event: CoachEvent) -> Result<CoachState, DuckError> {
        hold(&self.held)?.apply(line, event)
    }
}

impl Held {
    fn apply(&mut self, line: Option<i64>, event: CoachEvent) -> Result<CoachState, DuckError> {
        self.tools.check()?;
        let state = self.coach.apply((self.clock)(), event);
        self.tools.check()?;
        let send = self.lines.send(line, state.sender, state.send);
        Ok(CoachState {
            phones_in: count(state.phones_in),
            missing: state.missing.into_iter().map(number).collect(),
            digits: state.digits,
            locked_count: count(state.locked_count),
            seats: five(state.seats),
            answers_json: write(&state.answers),
            refused: refused(&state.refused),
            reasons: state.reasons.iter().map(|(seat, reason)| SeatReason { seat: number(*seat), reason_json: write(reason) }).collect(),
            fault: state.fault,
            send: send.into_iter().map(|(line, text)| Outgoing { line, text }).collect(),
        })
    }
    /// The state with nothing new. A message that cannot be read changes nothing in the core.
    fn look(&mut self) -> Result<CoachState, DuckError> {
        self.apply(None, CoachEvent::Got(String::new()))
    }
}

fn count(n: usize) -> i32 {
    i32::try_from(n).unwrap_or(i32::MAX)
}
