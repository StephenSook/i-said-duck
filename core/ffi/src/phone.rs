use crate::tools::{Bound, Clock, DeviceTools, RoomStore, clock, sized, stop};
use crate::{DuckError, RefusedArrow, SeatState, five, hold, number, read, refused, write};
use nearby::{Goals, Invite, Own, Phone, PhoneEvent, Saved};
use std::cell::RefCell;
use std::sync::{Arc, Mutex, PoisonError};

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

/// Why a phone cannot come back from a stored text.
#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum Unusable {
    Damaged,
    OtherRoom,
    OtherSeat,
    /// The room ended, or the text came from another phone or an earlier install.
    KeyGone,
}
impl From<nearby::Unusable> for DuckError {
    fn from(why: nearby::Unusable) -> Self {
        use nearby::Unusable as U;
        let why = match why {
            U::Damaged => Unusable::Damaged,
            U::OtherRoom => Unusable::OtherRoom,
            U::OtherSeat => Unusable::OtherSeat,
            U::OtherKey => Unusable::KeyGone,
        };
        Self::CannotComeBack { why }
    }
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
    /// This player's own arrow, the contract's `Draft`: the locked one, or else the last one given to `draw`.
    pub drawing_json: Option<String>,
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
    device: Arc<dyn DeviceTools>,
    key_name: String,
    store: Arc<dyn RoomStore>,
    /// What the app stored last.
    stored: String,
    /// Why this room takes no more steps.
    closed: Option<DuckError>,
}

#[uniffi::export]
impl PhoneRoom {
    /// `invite` is the text of the scanned code. This makes a new key for this room, and sends nothing yet.
    /// `AlreadyJoined` if this phone has a key for that seat: then use `come_back`.
    #[uniffi::constructor]
    pub fn new(invite: String, tools: Arc<dyn DeviceTools>, store: Arc<dyn RoomStore>) -> Result<Self, DuckError> {
        Self::with_clock(invite, tools, store, clock())
    }

    /// The room as it was when the app was closed. `state` is the last text `store` was given, and `invite` is the code of the room
    /// and the seat it must be for. Say `connected` when the line is up.
    #[uniffi::constructor]
    pub fn come_back(invite: String, state: String, tools: Arc<dyn DeviceTools>, store: Arc<dyn RoomStore>) -> Result<Self, DuckError> {
        Self::back_with_clock(invite, state, tools, store, clock())
    }

    /// The player leaves this room, or it is over. The store is cleared and then the key is forgotten, so nothing can come back
    /// from an old copy. If this fails, call it again. If the app was closed first, call `forget_room` at the next start.
    pub fn end(&self) -> Result<(), DuckError> {
        // Also after a panic halfway: leaving must always work.
        let mut held = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        held.closed = Some(DuckError::RoomOver);
        forget(&*held.device, &*held.store, &held.key_name)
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

    /// Call this when the player lifts the finger, with the contract's `Draft`. Nothing is sent. It is there again if the app is closed.
    pub fn draw(&self, draft_json: String) -> Result<PhoneState, DuckError> {
        self.step(PhoneEvent::Draw(read(&draft_json)?))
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
    pub fn with_clock(invite: String, device: Arc<dyn DeviceTools>, store: Arc<dyn RoomStore>, clock: Clock) -> Result<Self, DuckError> {
        let invite: Invite = serde_json::from_str(&invite).map_err(|_| DuckError::BadInvite)?;
        let key_name = key_name(&*device, &invite)?;
        // A new key would take the place of the old one, and then the saved room could not come back.
        if device.kept_key(key_name.clone()).map_err(stop)?.is_some() {
            return Err(DuckError::AlreadyJoined);
        }
        let make = || {
            let (tools, key) = Bound::with(device.clone(), device.new_kept_key(key_name.clone()).map_err(stop)?)?;
            let phone = Phone::new(invite, &key, tools.clone()).ok_or(DuckError::BadInvite)?;
            let mut held = Held { phone, tools, clock, device: device.clone(), key_name: key_name.clone(), store, stored: String::new(), closed: None };
            held.keep()?;
            Ok(Self(Mutex::new(held)))
        };
        // From here on the key is the one made above, so nobody else needs it.
        make().inspect_err(|_| _ = device.forget_key(key_name.clone()))
    }
    #[doc(hidden)]
    pub fn back_with_clock(invite: String, state: String, device: Arc<dyn DeviceTools>, store: Arc<dyn RoomStore>, clock: Clock) -> Result<Self, DuckError> {
        let invite: Invite = serde_json::from_str(&invite).map_err(|_| DuckError::BadInvite)?;
        let failed = RefCell::new(None);
        let saved = Saved::read(&state, &invite, |bytes| {
            sized(device.sha256(bytes.to_vec())).unwrap_or_else(|e| {
                failed.replace(Some(e));
                [0; 32]
            })
        });
        if let Some(e) = failed.take() {
            return Err(e);
        }
        let saved = saved?;
        let key_name = key_name(&*device, &invite)?;
        let key = device.kept_key(key_name.clone()).map_err(stop)?.ok_or(DuckError::CannotComeBack { why: Unusable::KeyGone })?;
        let (tools, key) = Bound::with(device.clone(), key)?;
        let phone = Phone::back(saved, &key, tools.clone(), clock())?;
        Ok(Self(Mutex::new(Held { phone, tools, clock, device, key_name, store, stored: state, closed: None })))
    }
    fn step(&self, event: PhoneEvent) -> Result<PhoneState, DuckError> {
        hold(&self.0)?.apply(event)
    }
}

/// For a room that cannot come back: its key is gone, or the app was closed halfway through `end`. It clears the store and forgets
/// the key that `invite` belongs to. After this the phone can join again, with a new key. Never call it for a room that is still
/// open on this phone.
#[uniffi::export]
pub fn forget_room(invite: String, tools: Arc<dyn DeviceTools>, store: Arc<dyn RoomStore>) -> Result<(), DuckError> {
    let invite: Invite = serde_json::from_str(&invite).map_err(|_| DuckError::BadInvite)?;
    forget(&*tools, &*store, &key_name(&*tools, &invite)?)
}
/// The text goes first. If the app is closed in between, the arrow is gone from the phone, and a key with no text can only be forgotten.
fn forget(device: &dyn DeviceTools, store: &dyn RoomStore, key_name: &str) -> Result<(), DuckError> {
    store.clear().map_err(|e| DuckError::NotSaved { why: e.to_string() })?;
    device.forget_key(key_name.into()).map_err(stop)
}

/// Each seat of each room has a key of its own. The name says nothing about either.
fn key_name(device: &dyn DeviceTools, invite: &Invite) -> Result<String, DuckError> {
    let hash = sized::<32>(device.sha256(write(&(&invite.room, invite.seat)).into_bytes()))?;
    Ok(format!("duck-room-{}", nearby::base64url(&hash)))
}

impl Held {
    /// The app gives the new state to its store before it gets anything to send. So a phone that comes back knows all it ever signed.
    fn keep(&mut self) -> Result<(), DuckError> {
        let state = self.phone.save();
        self.tools.check()?;
        if state != self.stored {
            if let Err(e) = self.store.save(state.clone()) {
                // The core has gone further than what is stored, so this room stops here.
                let error = DuckError::NotSaved { why: e.to_string() };
                self.closed = Some(error.clone());
                return Err(error);
            }
            self.stored = state;
        }
        Ok(())
    }
    fn apply(&mut self, event: PhoneEvent) -> Result<PhoneState, DuckError> {
        if let Some(error) = &self.closed {
            return Err(error.clone());
        }
        self.tools.check()?;
        let state = self.phone.apply((self.clock)(), event);
        self.tools.check()?;
        self.keep()?;
        Ok(PhoneState {
            phones_in: state.phones_in.map(|n| i32::try_from(n).unwrap_or(i32::MAX)),
            digits: state.digits,
            round_json: state.round.as_ref().map(write),
            drawing_json: state.drawing.as_ref().map(write),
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
