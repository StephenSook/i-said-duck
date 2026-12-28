use crate::{
    Came, RefusedArrow, Tools, WAIT_MS, base64url, hex, index, is_fingerprint, line, refused_arrows, room_code, seat_state, seats, secret_is_long_enough, text, usable_answers,
};
use protocol::{Answer, Five, Goal, NearbyMsg, OpenedArrow, Places, Reason, Round, Seat, SeatState, key_bytes, list_bytes, lock_bytes, seal_bytes};

#[allow(clippy::large_enum_variant)] // one event is held at a time
pub enum CoachEvent {
    /// A phone sent this.
    Got(String),
    /// The line to this phone went down. It counts as back when it sends `Join` again.
    Dropped(Seat),
    /// Nobody can join after this. For one more player, start a new room.
    CloseJoining,
    /// `seal_hash` in the round is filled in here. `salt` is 32 random bytes in base64url, new for each round.
    /// Refused until the arrows of the round before are shown.
    StartRound { round: Round, goals: Vec<Goal>, salt: String },
    /// Stop waiting for answers. Refused until 30 seconds have passed, unless everyone has locked.
    CloseRound,
    /// Stop waiting for phones that do not sign or do not open.
    GoOn,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum To {
    All,
    One(Seat),
}

/// Which seat the message in this step was for. Whoever holds the lines needs it, to know which line leads to which phone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sender {
    /// A `join` this room took. It has no signature, so it can be a copy.
    Joined(Seat),
    /// Signed with the seat's own key.
    Signed(Seat),
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct CoachState {
    /// Nothing when the step was no message, or one this room did not take.
    pub sender: Option<Sender>,
    pub phones_in: usize,
    /// Before joining is closed: who joined and left. After it: whose key has not come, so there are no digits yet.
    pub missing: Vec<Seat>,
    pub digits: Option<String>,
    pub locked_count: usize,
    /// Nothing until the arrows are shown.
    pub seats: Option<[SeatState; 5]>,
    pub answers: Vec<Answer>,
    /// Why each seat that says `Refused` was refused.
    pub refused: Vec<RefusedArrow>,
    pub reasons: Vec<(Seat, Reason)>,
    pub fault: Option<String>,
    /// Send these now, in this order. They are given once.
    pub send: Vec<(To, String)>,
}

struct Player {
    key_hash: String,
    key: Option<String>,
    here: bool,
}
struct Playing {
    round: Round,
    goals: Vec<Goal>,
    salt: String,
    since: u64,
    commits: Places,
    /// The signature from each lock.
    locks: Places,
    list: Option<Places>,
    signatures: Places,
    /// The signatures went out, so the phones may open.
    all_signed: bool,
    came: [Option<Came>; 5],
    reasons: [Option<Reason>; 5],
    shown: bool,
}

/// The coach's device when it is honest. It makes nothing true: every phone checks what it sends.
pub struct Coach<T> {
    room: String,
    room_key: String,
    seat_codes: [String; 5],
    tools: T,
    players: [Option<Player>; 5],
    closed: bool,
    keys: Option<Places>,
    now: Option<Playing>,
    past: Vec<String>,
    sender: Option<Sender>,
    fault: Option<String>,
    send: Vec<(To, String)>,
}

impl<T: Tools> Coach<T> {
    /// `room_key` is this device's public key for this room, as 65 raw bytes. Each seat code is random and used once.
    pub fn new(room: String, room_key: &[u8; 65], seat_codes: [String; 5], tools: T) -> Self {
        let room_key = base64url(room_key);
        Self { room, room_key, seat_codes, tools, players: Default::default(), closed: false, keys: None, now: None, past: vec![], sender: None, fault: None, send: vec![] }
    }

    pub fn apply(&mut self, now: u64, event: CoachEvent) -> CoachState {
        self.sender = None;
        self.fault = self.take(now, event).err().map(Into::into);
        self.go_on(false);
        self.state()
    }

    fn take(&mut self, now: u64, event: CoachEvent) -> Result<(), &'static str> {
        match event {
            CoachEvent::Got(text) => {
                if let Some((msg, signed)) = line::read(&text) {
                    return self.hear(msg, &signed);
                }
            }
            CoachEvent::Dropped(seat) => {
                if let Some(player) = &mut self.players[index(seat)] {
                    player.here = false;
                }
            }
            CoachEvent::CloseJoining => {
                if !self.closed {
                    // Someone who left would never show a key, and then nobody gets the digits.
                    self.players.iter_mut().for_each(|place| *place = place.take().filter(|p| p.here));
                }
                if self.players.iter().all(Option::is_none) {
                    return Err("Nobody has joined yet.");
                }
                if !self.closed {
                    self.closed = true;
                    self.say(To::All, &NearbyMsg::Joined { key_hashes: self.key_hashes() });
                }
            }
            CoachEvent::StartRound { round, goals, salt } => return self.start(now, round, goals, salt),
            CoachEvent::CloseRound => {
                let open = self.now.as_mut().filter(|p| p.list.is_none()).ok_or("There is no open round.")?;
                if now < open.since + WAIT_MS {
                    return Err("Give everyone 30 seconds first.");
                }
                self.make_list();
            }
            CoachEvent::GoOn if self.closed && self.keys.is_none() => {
                return Err("Some phones have not shown their key. Wait for them to come back, or start a new room.");
            }
            CoachEvent::GoOn => self.go_on(true),
        }
        Ok(())
    }

    fn start(&mut self, now: u64, mut round: Round, goals: Vec<Goal>, salt: String) -> Result<(), &'static str> {
        if self.keys.is_none() {
            return Err("Close joining first, and check the six digits together.");
        }
        if goals.is_empty() || !secret_is_long_enough(&salt) {
            return Err("Mark a good answer first. The salt must be 32 random bytes.");
        }
        // Every phone takes a new round at once, so the locked answers of the open one would be gone.
        if self.now.as_ref().is_some_and(|p| !p.shown) {
            return Err("The last round is still open. Show its answers first. After 30 seconds you can close it without the missing ones.");
        }
        if self.now.as_ref().is_some_and(|p| p.round.id == round.id) || self.past.contains(&round.id) {
            return Err("That round was played already.");
        }
        round.seal_hash = hex(&self.tools.sha256(&seal_bytes(&self.room, &round.id, &round.wording, &goals, &salt)));
        self.say(To::All, &NearbyMsg::Round { round: round.clone() });
        let next = Playing {
            round,
            goals,
            salt,
            since: now,
            commits: Default::default(),
            locks: Default::default(),
            list: None,
            signatures: Default::default(),
            all_signed: false,
            came: Default::default(),
            reasons: Default::default(),
            shown: false,
        };
        if let Some(before) = self.now.replace(next) {
            self.past.push(before.round.id);
        }
        Ok(())
    }

    fn hear(&mut self, msg: NearbyMsg, signed: &line::Signed) -> Result<(), &'static str> {
        match msg {
            NearbyMsg::Join { seat_code, key_hash } => return self.join(&seat_code, key_hash),
            NearbyMsg::Key { seat, phone_key } => {
                let fits = text::key(&phone_key).is_some() && signed.is_from(&self.tools, &self.room, &u8::from(seat).to_string(), &phone_key);
                let hash = hex(&self.tools.sha256(&key_bytes(&self.room, seat, &phone_key)));
                let taken = phone_key == self.room_key || seats().any(|s| s != seat && self.key(s) == Some(&phone_key));
                let player = self.players[index(seat)].as_mut().filter(|p| self.closed && fits && !taken && p.key_hash == hash);
                player.ok_or("A phone sent a key that does not fit. Start a new room.")?.key = Some(phone_key);
                self.sender = Some(Sender::Signed(seat));
            }
            NearbyMsg::Commit { round_id, seat, hash, signature } => {
                self.from(seat, &round_id, signed)?;
                let (Some(open), Some(keys), Some(key)) = (&self.now, &self.keys, self.key(seat)) else { return Ok(()) };
                // Every phone refuses a list with one of these in it, or with one bad signature.
                if !is_fingerprint(&hash) {
                    return Err("A lock was not a fingerprint, so it does not count.");
                }
                if !line::verify(&self.tools, key, &lock_bytes(&self.room, &self.room_key, keys, &open.round, seat, &hash), &signature) {
                    return Err("A lock was not signed for this round, so it does not count.");
                }
                let open = self.now.as_mut().expect("read above");
                let place = &mut open.commits[index(seat)];
                if place.as_ref() == Some(&hash) {
                    return Ok(()); // sent twice
                }
                if place.is_some() {
                    return Err("A seat tried to lock a second answer. The first one stays.");
                }
                if open.list.is_some() {
                    return Err("An answer came after the round was closed, so it does not count.");
                }
                *place = Some(hash);
                open.locks[index(seat)] = Some(signature);
            }
            NearbyMsg::ListSigned { round_id, seat, signature } => {
                self.from(seat, &round_id, signed)?;
                let (Some(open), Some(keys), Some(key)) = (&self.now, &self.keys, self.key(seat)) else { return Ok(()) };
                let hashes = open.list.as_ref().ok_or("A signature came before the list.")?;
                let bytes = list_bytes(&self.room, &self.room_key, keys, &open.round, hashes);
                if !line::verify(&self.tools, key, &bytes, &signature) {
                    return Err("A phone signed something else. Its signature is not used.");
                }
                let late = open.all_signed;
                let first = self.now.as_mut().expect("read above").signatures[index(seat)].replace(signature).is_none();
                if late {
                    // It may be the third, and then nobody has to tap any more. One sent again is news to nobody else.
                    self.say_signatures(if first { To::All } else { To::One(seat) });
                }
            }
            NearbyMsg::Open { round_id, seat, draft, secret } => {
                self.from(seat, &round_id, signed)?;
                let (Some(open), Some(keys)) = (&mut self.now, &self.keys) else { return Ok(()) };
                let hashes = open.list.as_ref().filter(|_| open.all_signed).ok_or("An arrow came before the round was closed.")?;
                let place = &mut open.came[index(seat)];
                if place.as_ref().is_some_and(|c| c.fits) {
                    return Ok(());
                }
                let protocol::Draft { path, leave_at, stamp, end_level, stroke_ms, hold } = draft;
                let answer = Answer { path, leave_at, stamp, end_level, stroke_ms, hold, seat, round_id };
                // One that does not match is passed on too, so every phone can see that for itself.
                *place = Some(Came::check(&self.tools, &self.room, &open.round, keys, hashes, OpenedArrow { answer, secret, late: open.shown }));
                if open.shown {
                    self.show(To::All);
                }
            }
            NearbyMsg::Reason { round_id, seat, reason } => {
                self.from(seat, &round_id, signed)?.reasons[index(seat)].get_or_insert(reason);
            }
            _ => {}
        }
        Ok(())
    }

    /// The round, if this message is about it and was signed by that seat.
    fn from(&mut self, seat: Seat, round_id: &str, signed: &line::Signed) -> Result<&mut Playing, &'static str> {
        let ok = self.key(seat).is_some_and(|key| signed.is_from(&self.tools, &self.room, &u8::from(seat).to_string(), key));
        if ok {
            self.sender = Some(Sender::Signed(seat));
        }
        self.now.as_mut().filter(|p| ok && p.round.id == round_id).ok_or("A message came from the wrong phone, or about another round.")
    }

    /// Nothing proves who sent this one. A copy can make a seat look present, and no more: every other message needs the seat's key.
    fn join(&mut self, seat_code: &str, key_hash: String) -> Result<(), &'static str> {
        let seat = seats().find(|&s| self.seat_codes[index(s)] == seat_code).ok_or("That seat code is not for this room.")?;
        let place = &mut self.players[index(seat)];
        match place {
            Some(player) if player.key_hash == key_hash => player.here = true,
            Some(_) => return Err("That seat code was used already."),
            None if self.closed => {
                // Its own screen then says that it is not in this room.
                self.say(To::One(seat), &NearbyMsg::Joined { key_hashes: self.key_hashes() });
                return Err("Joining is closed. For one more player, start a new room.");
            }
            None => *place = Some(Player { key_hash, key: None, here: true }),
        }
        self.sender = Some(Sender::Joined(seat));
        if self.closed {
            self.catch_up(To::One(seat));
        }
        Ok(())
    }

    /// A phone that comes back gets everything again, in order. It answers each with what it has.
    fn catch_up(&mut self, to: To) {
        self.say(to, &NearbyMsg::Joined { key_hashes: self.key_hashes() });
        let Some(phone_keys) = self.keys.clone() else { return };
        self.say(to, &NearbyMsg::Keys { phone_keys });
        let Some(open) = &self.now else { return };
        let (round, list, signatures, all_signed, shown) = (open.round.clone(), open.list.clone(), open.locks.clone(), open.all_signed, open.shown);
        let round_id = round.id.clone();
        self.say(to, &NearbyMsg::Round { round });
        if let Some(hashes) = list {
            self.say(to, &NearbyMsg::List { round_id, hashes, signatures });
        }
        if all_signed {
            self.say_signatures(to);
        }
        if shown {
            self.show(to);
        }
    }

    /// Takes each next step as soon as nobody has to be waited for. `anyway` skips the phones that do not answer.
    fn go_on(&mut self, anyway: bool) {
        if self.closed && self.keys.is_none() && self.players.iter().flatten().all(|p| p.key.is_some()) {
            let phone_keys: Places = std::array::from_fn(|i| self.players[i].as_ref().and_then(|p| p.key.clone()));
            self.keys = Some(phone_keys.clone());
            self.say(To::All, &NearbyMsg::Keys { phone_keys });
        }
        let Some(open) = &self.now else { return };
        let everyone = |done: &dyn Fn(usize) -> bool, only_here: bool| (0..5).all(|i| self.players[i].as_ref().is_none_or(|p| done(i) || (only_here && !p.here)));
        let Some(list) = &open.list else {
            if everyone(&|i| open.commits[i].is_some(), false) {
                self.make_list();
            }
            return;
        };
        if !open.all_signed {
            if anyway || everyone(&|i| open.signatures[i].is_some(), true) {
                self.now.as_mut().expect("read above").all_signed = true;
                self.say_signatures(To::All);
            }
        } else if !open.shown && (anyway || everyone(&|i| list[i].is_none() || open.signatures[i].is_none() || open.came[i].is_some(), true)) {
            self.now.as_mut().expect("read above").shown = true;
            self.show(To::All);
        }
    }

    fn make_list(&mut self) {
        if let Some(open) = &mut self.now {
            let msg = NearbyMsg::List { round_id: open.round.id.clone(), hashes: open.commits.clone(), signatures: open.locks.clone() };
            open.list = Some(open.commits.clone());
            self.say(To::All, &msg);
        }
    }
    fn say_signatures(&mut self, to: To) {
        if let Some(open) = &self.now {
            let msg = NearbyMsg::AllSigned { round_id: open.round.id.clone(), signatures: open.signatures.clone() };
            self.say(to, &msg);
        }
    }
    fn show(&mut self, to: To) {
        if let Some(open) = &self.now {
            let arrows = open.came.iter().flatten().map(|c| OpenedArrow { answer: c.answer.clone(), secret: c.secret.clone(), late: c.late }).collect();
            let opened = NearbyMsg::Opened { round_id: open.round.id.clone(), arrows: Five(arrows) };
            let goals = NearbyMsg::CoachOpen { round_id: open.round.id.clone(), goals: open.goals.clone(), salt: open.salt.clone() };
            self.say(to, &opened);
            self.say(to, &goals);
        }
    }

    fn key(&self, seat: Seat) -> Option<&String> {
        self.players[index(seat)].as_ref()?.key.as_ref()
    }
    fn key_hashes(&self) -> Places {
        std::array::from_fn(|i| self.players[i].as_ref().map(|p| p.key_hash.clone()))
    }
    fn say(&mut self, to: To, msg: &NearbyMsg) {
        self.send.push((to, line::write(&self.tools, &self.room, "coach", msg)));
    }

    fn state(&mut self) -> CoachState {
        let mut state = CoachState {
            sender: self.sender,
            phones_in: self.players.iter().flatten().filter(|p| self.closed || p.here).count(),
            missing: seats().filter(|&s| self.players[index(s)].as_ref().is_some_and(|p| if self.closed { p.key.is_none() } else { !p.here })).collect(),
            digits: self.keys.as_ref().map(|keys| room_code(&self.room_key, keys, |b| self.tools.sha256(b))),
            fault: self.fault.clone(),
            send: std::mem::take(&mut self.send),
            ..Default::default()
        };
        if let Some(open) = &self.now {
            state.locked_count = open.commits.iter().flatten().count();
            if let Some(list) = open.list.as_ref().filter(|_| open.shown) {
                state.seats = Some(std::array::from_fn(|i| seat_state(&list[i], &open.came[i])));
                state.answers = usable_answers(&open.came);
                state.refused = refused_arrows(&open.came);
                state.reasons = seats().filter_map(|s| Some((s, open.reasons[index(s)].clone()?))).collect();
            }
        }
        state
    }
}
