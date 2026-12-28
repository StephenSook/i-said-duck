use crate::{
    Came, Checks, Invite, Real, RefusedArrow, Saved, Text, Tools, Unusable, WAIT_MS, base64url, drawing_fault, fingerprint, hex, index, is_fingerprint, line, refused_arrows,
    room_code, seat_state, seats, secret_is_long_enough, text, usable_answers,
};
use protocol::{
    Answer, Draft, Goal, NearbyMsg, OpenedArrow, Places, Reason, Round, Seat, SeatState, encode_nearby_msg, key_bytes, list_bytes, lock_bytes, parse_nearby_msg, seal_bytes,
};
use serde::{Deserialize, Serialize};
use std::marker::PhantomData;

pub enum PhoneEvent {
    /// The line to the coach's device is up, for the first time or again.
    Connected,
    /// The coach's device sent this.
    Got(String),
    /// The player says the digits they see are the ones read aloud.
    SameDigits,
    /// What the player has drawn so far. It stays on the phone, and it is there again if the app was closed.
    Draw(Draft),
    /// `secret` is 32 random bytes in base64url from the system, new for each lock.
    Lock { draft: Draft, secret: String },
    /// Kept on the phone, and sent together with the arrow.
    Reason(Reason),
    /// The player saw who is missing, and opens anyway.
    OpenAnyway,
    /// Time passed. Send one each second while a round is open.
    Clock,
}

/// The coach's marked answers.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub enum Goals {
    #[default]
    NotOpened,
    Opened(Vec<Goal>),
    /// They are not the ones she sealed before anyone drew.
    Changed,
}

/// What became of this phone's own arrow. Only its owner can know this.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Own {
    #[default]
    Fine,
    /// It was sent, and the coach's device says it was never opened.
    NotPassedOn,
    /// The coach's device passed on another arrow under this seat.
    Changed,
}

/// Something the coach's device did that a player must not miss. It stays on the screen until the room ends.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Warning {
    /// Nothing when it is about the whole room.
    pub round: Option<String>,
    pub text: Text,
}

/// Why something was refused, and whether the player can forget it.
enum Refused {
    Once(&'static str),
    Round(&'static str),
    Room(&'static str),
}
impl From<&'static str> for Refused {
    fn from(why: &'static str) -> Self {
        Self::Once(why)
    }
}
const LEFT_OUT: &str = "The list does not have your answer as you locked it, so this phone does not sign it.";

#[derive(Debug, Clone, PartialEq, Default)]
pub struct PhoneState {
    /// How many phones are in the room, so people can count them. Nothing until joining is closed.
    pub phones_in: Option<usize>,
    pub digits: Option<String>,
    pub round: Option<Round>,
    /// This player's own arrow: the one that is locked, or else what was drawn so far.
    pub drawing: Option<Draft>,
    pub locked: bool,
    /// Fewer than three signed. These seats did not, and the player must tap to open.
    pub missing: Option<Vec<Seat>>,
    /// Nothing until this phone has opened.
    pub seats: Option<[SeatState; 5]>,
    /// Only arrows that match their fingerprint and that a player could run.
    pub answers: Vec<Answer>,
    /// Why each seat that says `Refused` was refused.
    pub refused: Vec<RefusedArrow>,
    pub own: Own,
    pub goals: Goals,
    /// The coach's device sent a second list for the same round.
    pub two_lists: bool,
    /// What was refused just now, and what to do. The next step clears it.
    pub fault: Option<String>,
    /// These stay.
    pub warnings: Vec<Warning>,
    /// Send these to the coach's device now, in this order. They are given once.
    pub send: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Mine {
    draft: Draft,
    secret: String,
    hash: String,
    /// Made once, when the player locks. After a drop the same one goes out again.
    signature: String,
}
/// A list this phone signed, and the seats it knows signed the same one.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct List {
    hashes: Places,
    /// Made once. After a drop the same one goes out again.
    signature: String,
    by: [bool; 5],
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct Open {
    round: Round,
    /// On this phone's clock, so it means nothing after the app was closed. Then the wait starts again.
    #[serde(skip)]
    since: u64,
    /// What the player drew and did not lock.
    drawing: Option<Draft>,
    mine: Option<Mine>,
    reason: Option<Reason>,
    /// A list that came, and is not signed yet.
    waiting: Option<Places>,
    /// Never more than one. A test that takes the rule out can put two here.
    signed: Vec<List>,
    /// Which list was too short of signatures, so the player is asked.
    ask: Option<usize>,
    /// Which list this phone opened for.
    opened: Option<Places>,
    came: [Option<Came>; 5],
    shown: bool,
    /// The arrows came before this phone opened, so it has to ask for them again.
    too_soon: bool,
    goals: Goals,
    two_lists: bool,
}

pub struct Phone<T, C = Real> {
    invite: Invite,
    key: String,
    tools: T,
    key_hashes: Option<Places>,
    keys: Option<Places>,
    same_digits: bool,
    now: Option<Open>,
    /// Rounds that are over. None of them ever comes back.
    past: Vec<String>,
    /// What this phone signed and sent. The same words go out again with the same signature.
    said: Vec<line::Signed>,
    fault: Option<String>,
    warnings: Vec<Warning>,
    send: Vec<String>,
    checks: PhantomData<C>,
}

impl<T: Tools> Phone<T> {
    /// `key` is this phone's public key for this room, as 65 raw bytes. Nothing if the coach's code does not hold a key.
    pub fn new(invite: Invite, key: &[u8; 65], tools: T) -> Option<Self> {
        Self::with_checks(invite, key, tools)
    }
    /// The phone as it was when `saved` was made. `key` is the public half of the key in this phone's key store.
    /// The 30 seconds of an open round start again at `now`.
    pub fn back(saved: Saved, key: &[u8; 65], tools: T, now: u64) -> Result<Self, Unusable> {
        Self::back_with_checks(saved, key, tools, now)
    }
}

impl<T: Tools, C: Checks> Phone<T, C> {
    #[doc(hidden)]
    pub fn with_checks(invite: Invite, key: &[u8; 65], tools: T) -> Option<Self> {
        text::key(&invite.room_key)?;
        let key = base64url(key);
        Some(Self {
            invite,
            key,
            tools,
            key_hashes: None,
            keys: None,
            same_digits: false,
            now: None,
            past: vec![],
            said: vec![],
            fault: None,
            warnings: vec![],
            send: vec![],
            checks: PhantomData,
        })
    }

    #[doc(hidden)]
    pub fn back_with_checks(saved: Saved, key: &[u8; 65], tools: T, now: u64) -> Result<Self, Unusable> {
        let Saved { invite, key: saved_key, key_hashes, keys, same_digits, now: open, past, said, fault, warnings } = saved;
        if saved_key != base64url(key) {
            return Err(Unusable::OtherKey);
        }
        let mut phone = Self::with_checks(invite, key, tools).ok_or(Unusable::Damaged)?;
        phone.now = open.map(|open| Open { since: now, ..open });
        (phone.key_hashes, phone.keys, phone.same_digits, phone.past, phone.said, phone.fault, phone.warnings) = (key_hashes, keys, same_digits, past, said, fault, warnings);
        Ok(phone)
    }
    /// Everything this phone needs to come back, as one text. Store it before anything in `send` leaves the phone.
    /// It holds the arrow and its secret, so nobody else may read it. The private key is not in it.
    pub fn save(&self) -> String {
        let Self { invite, key, key_hashes, keys, same_digits, now, past, said, fault, warnings, .. } = self;
        let saved = Saved {
            invite: invite.clone(),
            key: key.clone(),
            key_hashes: key_hashes.clone(),
            keys: keys.clone(),
            same_digits: *same_digits,
            now: now.clone(),
            past: past.clone(),
            said: said.clone(),
            fault: fault.clone(),
            warnings: warnings.clone(),
        };
        saved.write(|bytes| self.tools.sha256(bytes))
    }

    /// `now` is this phone's own clock in milliseconds. It only has to go forward.
    pub fn apply(&mut self, now: u64, event: PhoneEvent) -> PhoneState {
        let result = self.take(now, event);
        if let Err(why) = result.and_then(|()| self.sign_list(now)) {
            let (Refused::Once(text) | Refused::Round(text) | Refused::Room(text)) = why;
            self.fault = Some(text.into());
            match why {
                Refused::Once(_) => {}
                Refused::Round(_) => self.warn(self.now.as_ref().map(|o| o.round.id.clone()), text),
                Refused::Room(_) => self.warn(None, text),
            }
        }
        self.open_if_enough();
        self.state()
    }

    fn warn(&mut self, round: Option<String>, text: &'static str) {
        let warning = Warning { round, text: text.into() };
        if !self.warnings.contains(&warning) {
            self.warnings.push(warning);
        }
    }

    fn take(&mut self, now: u64, event: PhoneEvent) -> Result<(), Refused> {
        // A message clears the last fault only once we know the coach's device sent it.
        if !matches!(event, PhoneEvent::Clock | PhoneEvent::Got(_)) {
            self.fault = None;
        }
        match event {
            PhoneEvent::Clock => {}
            PhoneEvent::Connected => {
                self.join();
            }
            PhoneEvent::Got(text) => {
                // What the coach's key did not sign did not come from the coach.
                if let Some((msg, signed)) = line::read(&text)
                    && signed.is_from(&self.tools, &self.invite.room, "coach", &self.invite.room_key)
                {
                    self.fault = None;
                    return self.hear(now, msg);
                }
            }
            PhoneEvent::SameDigits => {
                self.keys.as_ref().ok_or("There are no digits yet. Wait for the coach to close joining.")?;
                self.same_digits = true;
            }
            PhoneEvent::Draw(draft) => {
                let open = self.now.as_mut().ok_or("There is no round yet.")?;
                if open.mine.is_some() {
                    return Err("Your answer is locked already.".into());
                }
                open.drawing = Some(draft);
            }
            PhoneEvent::Lock { draft, secret } => return self.lock(draft, secret),
            PhoneEvent::Reason(reason) => {
                let open = self.now.as_mut().filter(|o| o.opened.is_none()).ok_or("The round is closed, so the reason stays as it was.")?;
                open.reason = Some(reason);
            }
            PhoneEvent::OpenAnyway => {
                let list = self.now.as_ref().filter(|o| o.opened.is_none()).and_then(|o| o.ask).ok_or("There is nothing to open yet.")?;
                self.open(list);
            }
        }
        Ok(())
    }

    fn hear(&mut self, now: u64, msg: NearbyMsg) -> Result<(), Refused> {
        let me = index(self.invite.seat);
        match msg {
            NearbyMsg::Joined { key_hashes } => {
                if self.key_hashes.as_ref().is_some_and(|known| *known != key_hashes) {
                    return Err(Refused::Room("The coach's device changed who is in the room. Start a new room."));
                }
                if key_hashes[me] != Some(self.key_hash(self.invite.seat, &self.key)) {
                    return Err(Refused::Room("The coach's device left this phone out. Start a new room."));
                }
                self.key_hashes = Some(key_hashes);
                self.say(&NearbyMsg::Key { seat: self.invite.seat, phone_key: self.key.clone() });
            }
            NearbyMsg::Keys { phone_keys } => {
                // The fingerprints came first and never change, so other keys can never fit later.
                self.check_keys(&phone_keys)?;
                self.keys = Some(phone_keys);
            }
            NearbyMsg::Round { round } => self.start(now, round)?,
            NearbyMsg::List { round_id, hashes, signatures } => {
                // Without this, an empty text and "no answer" would give the same signature and show different things.
                if !hashes.iter().flatten().all(|h| is_fingerprint(h)) {
                    return Err(Refused::Round("The list has something that is not a fingerprint, so this phone does not sign it."));
                }
                self.round(&round_id)?;
                let (Some(open), Some(keys)) = (&mut self.now, &self.keys) else { return Ok(()) };
                if let Some(list) = open.signed.iter().find(|l| l.hashes == hashes) {
                    let signature = list.signature.clone();
                    self.say(&NearbyMsg::ListSigned { round_id, seat: self.invite.seat, signature });
                } else {
                    // The same check runs again when the list is signed. This one says it at once.
                    if !C::may_sign(!open.signed.is_empty(), true) {
                        open.two_lists = true;
                        return Err(Refused::Round("The coach's device sent a second list for this round. This phone signs only the first."));
                    }
                    // A wrong place of our own is said more clearly when the list would be signed.
                    let own_place_right = hashes[me].as_ref() == open.mine.as_ref().map(|m| &m.hash);
                    let real = line::locks_are_real(&self.tools, &self.invite.room, &self.invite.room_key, keys, &open.round, &hashes, &signatures);
                    if own_place_right && !C::locks_are_real(real) {
                        return Err(Refused::Round("The list has a lock that its player did not sign for this round, so this phone does not sign it."));
                    }
                    open.waiting = Some(hashes);
                }
            }
            NearbyMsg::AllSigned { round_id, signatures } => self.all_signed(&round_id, &signatures)?,
            NearbyMsg::Opened { round_id, arrows } => self.arrows(&round_id, arrows.0)?,
            NearbyMsg::CoachOpen { round_id, goals, salt } => {
                let (room, tools) = (&self.invite.room, &self.tools);
                let open = self.now.as_mut().filter(|o| o.round.id == round_id && o.opened.is_some()).ok_or("The coach's answers came before this phone opened.")?;
                if !matches!(open.goals, Goals::Opened(_)) {
                    let seal = hex(&tools.sha256(&seal_bytes(room, &round_id, &open.round.wording, &goals, &salt)));
                    open.goals = if seal == open.round.seal_hash { Goals::Opened(goals) } else { Goals::Changed };
                }
            }
            // The rest go to the coach's device, never to a phone.
            _ => {}
        }
        Ok(())
    }

    fn check_keys(&self, keys: &Places) -> Result<(), Refused> {
        let hashes = self.key_hashes.as_ref().ok_or("The keys came before the list of who is in.")?;
        for seat in seats() {
            let i = index(seat);
            let fits = match (&keys[i], &hashes[i]) {
                (Some(key), Some(hash)) => text::key(key).is_some() && self.key_hash(seat, key) == *hash,
                (None, None) => true,
                _ => false,
            };
            if !C::key_fits(fits) {
                return Err(Refused::Room("A key does not fit its fingerprint, so someone may be in the middle. Start a new room."));
            }
            if keys[i].is_some() && (keys[i].as_ref() == Some(&self.invite.room_key) || keys[..i].contains(&keys[i])) {
                return Err(Refused::Room("Two devices have the same key. Start a new room."));
            }
        }
        if keys[index(self.invite.seat)].as_ref() != Some(&self.key) {
            return Err(Refused::Room("The coach's device has another key for this phone. Start a new room."));
        }
        Ok(())
    }

    fn start(&mut self, now: u64, round: Round) -> Result<(), Refused> {
        self.keys.as_ref().ok_or("The round came before the digits.")?;
        if self.past.contains(&round.id) {
            return Err("That round is over.".into());
        }
        match &self.now {
            Some(open) if open.round == round => {
                let again = open.mine.as_ref().filter(|_| open.signed.is_empty()).map(|m| (m.hash.clone(), m.signature.clone()));
                if let Some((hash, signature)) = again {
                    self.say(&NearbyMsg::Commit { round_id: round.id, seat: self.invite.seat, hash, signature });
                }
                return Ok(());
            }
            Some(open) if open.round.id == round.id => {
                return Err(Refused::Round("The coach's device changed the round under the same name. This phone keeps the first."));
            }
            Some(open) => {
                let id = open.round.id.clone();
                if open.mine.is_some() && open.opened.is_none() {
                    self.warn(Some(id.clone()), "A new round started before your locked answer was opened.");
                }
                self.past.push(id);
                self.said.truncate(1); // the first is this phone's key. The rest was about the old round
            }
            None => {}
        }
        self.now = Some(Open {
            round,
            since: now,
            drawing: None,
            mine: None,
            reason: None,
            waiting: None,
            signed: vec![],
            ask: None,
            opened: None,
            came: Default::default(),
            shown: false,
            too_soon: false,
            goals: Goals::NotOpened,
            two_lists: false,
        });
        Ok(())
    }

    fn lock(&mut self, draft: Draft, secret: String) -> Result<(), Refused> {
        if !self.same_digits {
            return Err("First check that every screen shows the same six digits.".into());
        }
        let open = self.now.as_ref().ok_or("There is no round yet.")?;
        if open.mine.is_some() {
            return Err("Your answer is locked already.".into());
        }
        if open.waiting.is_some() || !open.signed.is_empty() {
            return Err("The round is closed.".into());
        }
        if !secret_is_long_enough(&secret) {
            return Err("The secret must be 32 random bytes.".into());
        }
        // The others will read this message with the same rules, so an answer they would refuse is never locked.
        let round_id = open.round.id.clone();
        let msg = NearbyMsg::Open { round_id: round_id.clone(), seat: self.invite.seat, draft: draft.clone(), secret: secret.clone() };
        parse_nearby_msg(&encode_nearby_msg(&msg)).map_err(|_| "This arrow cannot be sent. Draw it again.")?;
        if let Some(why) = drawing_fault(&draft, self.invite.seat, &open.round) {
            return Err(why.into());
        }
        let hash = fingerprint(&self.tools, &self.invite.room, &open.round, self.invite.seat, &self.key, &draft, &secret);
        let keys = self.keys.as_ref().ok_or("There are no digits yet.")?;
        let bytes = lock_bytes(&self.invite.room, &self.invite.room_key, keys, &open.round, self.invite.seat, &hash);
        let signature = base64url(&self.tools.sign(&bytes));
        self.say(&NearbyMsg::Commit { round_id, seat: self.invite.seat, hash: hash.clone(), signature: signature.clone() });
        let open = self.now.as_mut().expect("checked above");
        open.drawing = None;
        open.mine = Some(Mine { draft, secret, hash, signature });
        Ok(())
    }

    /// Signs the list that is waiting, once its own place is right and nobody was cut short.
    fn sign_list(&mut self, now: u64) -> Result<(), Refused> {
        let (Some(open), Some(keys)) = (&mut self.now, &self.keys) else { return Ok(()) };
        let Some(hashes) = &open.waiting else { return Ok(()) };
        let own_place_right = hashes[index(self.invite.seat)].as_ref() == open.mine.as_ref().map(|m| &m.hash);
        if !C::may_sign(!open.signed.is_empty(), own_place_right) {
            open.waiting = None;
            return Err(Refused::Round(LEFT_OUT));
        }
        let cut_short = (0..5).any(|i| keys[i].is_some() && hashes[i].is_none());
        if cut_short && now < open.since + WAIT_MS {
            return Ok(()); // the clock brings us back here
        }
        let hashes = open.waiting.take().expect("checked above");
        let mut by = [false; 5];
        by[index(self.invite.seat)] = true;
        let bytes = list_bytes(&self.invite.room, &self.invite.room_key, keys, &open.round, &hashes);
        let signature = base64url(&self.tools.sign(&bytes));
        open.signed.push(List { hashes, signature: signature.clone(), by });
        // The answer counts after all.
        let round_id = open.round.id.clone();
        self.warnings.retain(|w| w.round.as_ref() != Some(&round_id) || w.text != LEFT_OUT);
        self.say(&NearbyMsg::ListSigned { round_id, seat: self.invite.seat, signature });
        Ok(())
    }

    /// Checks every signature against this phone's own copy of the list. One that does not fit spoils the whole message.
    fn all_signed(&mut self, round_id: &str, signatures: &Places) -> Result<(), Refused> {
        self.round(round_id)?;
        let (Some(open), Some(keys)) = (&mut self.now, &self.keys) else { return Ok(()) };
        if open.signed.is_empty() {
            return Err("The signatures came before this phone signed the list.".into());
        }
        for (at, list) in open.signed.iter_mut().enumerate() {
            let bytes = list_bytes(&self.invite.room, &self.invite.room_key, keys, &open.round, &list.hashes);
            let good = |i: usize| match (&signatures[i], &keys[i]) {
                (Some(signature), Some(key)) => line::verify(&self.tools, key, &bytes, signature),
                (signature, _) => signature.is_none(),
            };
            if (0..5).all(good) {
                (0..5).for_each(|i| list.by[i] |= signatures[i].is_some());
                open.ask = Some(at);
                if open.opened.is_some() {
                    self.send_arrow(); // it may have been lost on the way
                }
                return Ok(());
            }
        }
        Err(Refused::Round("A signature does not fit the list on this phone, so your arrow stays here."))
    }

    /// The one rule decides for every list this phone has, signed or not.
    fn open_if_enough(&mut self) {
        let Some(open) = self.now.as_ref().filter(|o| o.opened.is_none()) else { return };
        let unsigned = open.waiting.iter().map(|hashes| (false, 0, hashes));
        let signed = open.ask.map(|at| &open.signed[at]).map(|l| (true, l.by.iter().filter(|b| **b).count(), &l.hashes));
        let ready = unsigned.chain(signed).find(|&(signed, signers, _)| C::opens_by_itself(signed, signers));
        if let Some(hashes) = ready.map(|(_, _, hashes)| hashes.clone()) {
            self.open_for(hashes);
        }
    }
    fn open(&mut self, at: usize) {
        if let Some(hashes) = self.now.as_ref().map(|o| o.signed[at].hashes.clone()) {
            self.open_for(hashes);
        }
    }
    fn open_for(&mut self, hashes: Places) {
        if let Some(open) = &mut self.now {
            open.opened = Some(hashes);
            // With no arrow to send, nothing else tells the coach's device that this phone can see the others now.
            let ask_again = open.too_soon && open.mine.is_none();
            self.send_arrow();
            if ask_again {
                self.join();
            }
        }
    }

    /// The only place where an arrow leaves the phone.
    fn send_arrow(&mut self) {
        let Some(open) = &self.now else { return };
        let (round_id, seat) = (open.round.id.clone(), self.invite.seat);
        let reason = open.reason.clone().map(|reason| NearbyMsg::Reason { round_id: round_id.clone(), seat, reason });
        let arrow = open.mine.as_ref().map(|m| NearbyMsg::Open { round_id, seat, draft: m.draft.clone(), secret: m.secret.clone() });
        for msg in reason.into_iter().chain(arrow) {
            self.say(&msg);
        }
    }

    fn arrows(&mut self, round_id: &str, arrows: Vec<OpenedArrow>) -> Result<(), Refused> {
        self.round(round_id)?;
        let (Some(open), Some(keys)) = (&mut self.now, &self.keys) else { return Ok(()) };
        open.too_soon |= open.opened.is_none();
        let hashes = open.opened.as_ref().ok_or("The arrows came before this phone opened, so it does not show them.")?;
        for OpenedArrow { answer, secret, late } in arrows {
            let place = &mut open.came[index(answer.seat)];
            if place.as_ref().is_some_and(|c| c.fits) {
                continue; // a right arrow is never replaced
            }
            // The others were shown without it, whatever the coach's device says. A wrong one that came before changes nothing.
            let late = late || open.shown;
            let mut came = Came::check(&self.tools, &self.invite.room, &open.round, keys, hashes, OpenedArrow { answer, secret, late });
            came.fits = C::arrow_fits(came.fits);
            *place = Some(came);
        }
        open.shown = true;
        Ok(())
    }

    fn round(&mut self, id: &str) -> Result<&mut Open, &'static str> {
        self.now.as_mut().filter(|o| o.round.id == id).ok_or("That is about another round.")
    }
    fn key_hash(&self, seat: Seat, key: &str) -> String {
        hex(&self.tools.sha256(&key_bytes(&self.invite.room, seat, key)))
    }
    /// Also asks for everything this phone may have missed. Never signed, or the coach's device would know the key too soon.
    fn join(&mut self) {
        let key_hash = self.key_hash(self.invite.seat, &self.key);
        let msg = NearbyMsg::Join { seat_code: self.invite.seat_code.clone(), key_hash };
        if C::signs_join() { self.say(&msg) } else { self.send.push(line::write_unsigned(&msg)) }
    }
    fn say(&mut self, msg: &NearbyMsg) {
        let msg = encode_nearby_msg(msg);
        if let Some(before) = self.said.iter().find(|s| s.holds(&msg)) {
            return self.send.push(before.text());
        }
        let signed = line::sign(&self.tools, &self.invite.room, &u8::from(self.invite.seat).to_string(), msg);
        self.send.push(signed.text());
        self.said.push(signed);
    }

    fn state(&mut self) -> PhoneState {
        let mut state = PhoneState {
            phones_in: self.key_hashes.as_ref().map(|k| k.iter().flatten().count()),
            digits: self.keys.as_ref().map(|keys| room_code(&self.invite.room_key, keys, |b| self.tools.sha256(b))),
            fault: self.fault.clone(),
            warnings: self.warnings.clone(),
            send: std::mem::take(&mut self.send),
            ..Default::default()
        };
        let (Some(open), Some(keys)) = (&self.now, &self.keys) else { return state };
        state.round = Some(open.round.clone());
        state.drawing = open.mine.as_ref().map(|m| &m.draft).or(open.drawing.as_ref()).cloned();
        state.locked = open.mine.is_some();
        state.two_lists = open.two_lists;
        state.goals = open.goals.clone();
        match (&open.opened, open.ask) {
            (Some(hashes), _) => {
                state.seats = Some(std::array::from_fn(|i| seat_state(&hashes[i], &open.came[i])));
                state.answers = usable_answers(&open.came);
                state.refused = refused_arrows(&open.came);
                if open.shown && open.mine.is_some() {
                    state.own = match &open.came[index(self.invite.seat)] {
                        None => Own::NotPassedOn,
                        Some(c) if !c.fits => Own::Changed,
                        _ => Own::Fine,
                    };
                }
            }
            (None, Some(at)) => state.missing = Some(seats().filter(|&s| keys[index(s)].is_some() && !open.signed[at].by[index(s)]).collect()),
            _ => {}
        }
        state
    }
}
