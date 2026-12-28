use crate::tools::{Bound, Clock, DeviceTools, clock};
use crate::{DuckError, RefusedArrow, SeatState, five, hold, number, read, refused, write};
use nearby::{Goals, Own, Phone, PhoneEvent};
use std::sync::{Arc, Mutex};

/// The answers the coach marked before anyone drew.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Enum)]
pub enum CoachGoals {
    NotOpened,
    /// A list of the contract's `Goal`.
    Opened {
        goals_json: String,
    },
    /// They are not the ones she sealed.
    Changed,
}

/// What became of this phone's own arrow.
#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum OwnArrow {
    Fine,
    /// It was sent, and the coach's device says it was never opened.
    NotPassedOn,
    /// The coach's device passed on another arrow under this seat.
    Changed,
}

/// Something the coach's device did that a player must not miss. Show it until the room ends.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct Warning {
    /// The round's id. Nothing when it is about the whole room.
    pub round: Option<String>,
    pub text: String,
}

/// Everything a player's screen may show, after each step.
#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct PhoneState {
    /// So people can count the phones. Nothing until joining is closed.
    pub phones_in: Option<i32>,
    /// The player compares these with the ones read aloud, and then says `same_digits`.
    pub digits: Option<String>,
    /// The contract's `Round`.
    pub round_json: Option<String>,
    pub locked: bool,
    /// Fewer than three signed. Name these seats, and let the player tap to open.
    pub missing: Option<Vec<i32>>,
    /// Seat 1 first. Nothing until this phone has opened.
    pub seats: Option<Vec<SeatState>>,
    /// A list of the contract's `Answer`, only arrows that match and that a player could run.
    pub answers_json: String,
    pub refused: Vec<RefusedArrow>,
    pub own: OwnArrow,
    pub goals: CoachGoals,
    /// The coach's device sent a second list for the same round.
    pub two_lists: bool,
    /// What was refused just now, and what to do. The next step clears it.
    pub fault: Option<String>,
    pub warnings: Vec<Warning>,
    /// Send all of these to the coach's device, in this order. They are given once.
    pub send: Vec<String>,
}

/// One player's phone in a room with no server.
#[derive(uniffi::Object)]
pub struct PhoneRoom(Mutex<Held>);
struct Held {
    phone: Phone<Bound>,
    tools: Bound,
    clock: Clock,
}

#[uniffi::export]
impl PhoneRoom {
    /// `invite` is the text of the scanned code. This makes a new key for this room, and sends nothing yet.
    #[uniffi::constructor]
    pub fn new(invite: String, tools: Arc<dyn DeviceTools>) -> Result<Self, DuckError> {
        Self::with_clock(invite, tools, clock())
    }

    /// The line to the coach's device is up, for the first time or again after a drop.
    pub fn connected(&self) -> Result<PhoneState, DuckError> {
        self.step(PhoneEvent::Connected)
    }

    /// The coach's device sent this.
    pub fn got(&self, text: String) -> Result<PhoneState, DuckError> {
        self.step(PhoneEvent::Got(text))
    }

    /// The player says the digits on this screen are the ones read aloud. Never call this without asking.
    pub fn same_digits(&self) -> Result<PhoneState, DuckError> {
        self.step(PhoneEvent::SameDigits)
    }

    /// `draft_json` is the contract's `Draft`. Only a sealed fingerprint leaves the phone. The arrow stays until the round is closed.
    pub fn lock(&self, draft_json: String) -> Result<PhoneState, DuckError> {
        let draft = read(&draft_json)?;
        let mut held = hold(&self.0)?;
        let secret = held.tools.secret()?;
        held.apply(PhoneEvent::Lock { draft, secret })
    }

    /// `reason_json` is the contract's `Reason`. It stays here, and goes out together with the arrow.
    pub fn reason(&self, reason_json: String) -> Result<PhoneState, DuckError> {
        self.step(PhoneEvent::Reason(read(&reason_json)?))
    }

    /// The player saw who is `missing`, and opens anyway.
    pub fn open_anyway(&self) -> Result<PhoneState, DuckError> {
        self.step(PhoneEvent::OpenAnyway)
    }

    /// Call this once a second while a round is open.
    pub fn tick(&self) -> Result<PhoneState, DuckError> {
        self.step(PhoneEvent::Clock)
    }
}

impl PhoneRoom {
    /// For tests, which cannot wait 30 seconds. An app has no way to reach this.
    #[doc(hidden)]
    pub fn with_clock(invite: String, tools: Arc<dyn DeviceTools>, clock: Clock) -> Result<Self, DuckError> {
        let invite = serde_json::from_str(&invite).map_err(|_| DuckError::BadInvite)?;
        let (tools, key) = Bound::new(tools)?;
        let phone = Phone::new(invite, &key, tools.clone()).ok_or(DuckError::BadInvite)?;
        Ok(Self(Mutex::new(Held { phone, tools, clock })))
    }
    fn step(&self, event: PhoneEvent) -> Result<PhoneState, DuckError> {
        hold(&self.0)?.apply(event)
    }
}

impl Held {
    fn apply(&mut self, event: PhoneEvent) -> Result<PhoneState, DuckError> {
        self.tools.check()?;
        let state = self.phone.apply((self.clock)(), event);
        self.tools.check()?;
        Ok(PhoneState {
            phones_in: state.phones_in.map(|n| i32::try_from(n).unwrap_or(i32::MAX)),
            digits: state.digits,
            round_json: state.round.as_ref().map(write),
            locked: state.locked,
            missing: state.missing.map(|seats| seats.into_iter().map(number).collect()),
            seats: five(state.seats),
            answers_json: write(&state.answers),
            refused: refused(&state.refused),
            own: match state.own {
                Own::Fine => OwnArrow::Fine,
                Own::NotPassedOn => OwnArrow::NotPassedOn,
                Own::Changed => OwnArrow::Changed,
            },
            goals: match state.goals {
                Goals::NotOpened => CoachGoals::NotOpened,
                Goals::Opened(goals) => CoachGoals::Opened { goals_json: write(&goals) },
                Goals::Changed => CoachGoals::Changed,
            },
            two_lists: state.two_lists,
            fault: state.fault,
            warnings: state.warnings.into_iter().map(|w| Warning { round: w.round, text: w.text.into() }).collect(),
            send: state.send,
        })
    }
}
