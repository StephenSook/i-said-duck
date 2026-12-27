//! One phone's end of a room, with no line and no clock of its own. The phone tells it what happened,
//! and it says what the screen may show and what to send now. It follows web/src/local/link.ts.
use protocol::{ClientMsg, Hello, Role, ServerMsg, View, parse_server_msg};
use std::mem::{discriminant, take};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum At {
    #[default]
    Joining,
    Open,
    /// The line dropped, and the phone is trying again.
    Left,
    NoRoom,
    Refused,
}

pub enum Event {
    /// The line is up.
    Opened,
    /// The room said this.
    Heard(String),
    /// The player or the coach did this.
    Do(ClientMsg),
    Dropped,
    RoomGone,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct ClientState {
    pub at: At,
    pub role: Option<Role>,
    /// The phone keeps this, and comes back with it after a drop.
    pub key: Option<String>,
    pub view: Option<View>,
    /// Why the last message was refused, and what to do.
    pub fault: Option<String>,
    /// Something was sent and the room has not answered yet.
    pub waiting: bool,
    /// Something is kept here until the room is back.
    pub held: bool,
    /// Send these now, in this order. They are given once.
    pub send: Vec<ClientMsg>,
}

pub struct RoomClient {
    state: ClientState,
    seat_code: Option<String>,
    outbox: Vec<ClientMsg>,
    /// The next view is the greeting, not an answer.
    greeting: bool,
    /// The view after a refusal must not wipe the reason.
    just_refused: bool,
}

impl RoomClient {
    pub fn new(seat_code: Option<String>, key: Option<String>) -> Self {
        Self { state: ClientState { key, ..Default::default() }, seat_code, outbox: vec![], greeting: false, just_refused: false }
    }

    pub fn apply(&mut self, event: Event) -> ClientState {
        let mut send = vec![];
        match event {
            Event::Opened => match (&self.state.key, &self.seat_code) {
                (Some(token), _) => send.push(ClientMsg::Hello(Hello::Key { token: token.clone() })),
                (None, Some(code)) => send.push(ClientMsg::Hello(Hello::Seat { seat_code: code.clone() })),
                (None, None) => {
                    self.state.at = At::Refused;
                    self.state.fault = Some("This phone has no seat yet. Type your seat code.".into());
                }
            },
            // A message this phone cannot read is not an answer.
            Event::Heard(json) => {
                if let Ok(msg) = parse_server_msg(&json) {
                    self.hear(msg, &mut send);
                }
            }
            Event::Do(msg) => self.act(msg, &mut send),
            Event::Dropped => self.leave(At::Left),
            Event::RoomGone => self.leave(At::NoRoom),
        }
        ClientState { send, ..self.state.clone() }
    }

    fn leave(&mut self, at: At) {
        self.state.at = at;
        self.state.waiting = false;
    }

    fn hear(&mut self, msg: ServerMsg, send: &mut Vec<ClientMsg>) {
        match msg {
            ServerMsg::Welcome { role, token } => {
                self.greeting = true;
                self.state.at = At::Open;
                self.state.role = Some(role);
                // Using the key once tells the room it arrived, and spends the seat code for good.
                if let Role::Player(_) = role {
                    send.push(ClientMsg::Hello(Hello::Key { token: token.clone() }));
                }
                self.state.key = Some(token);
            }
            ServerMsg::Refused { why, fix, .. } => {
                self.just_refused = true;
                self.state.waiting = false;
                self.state.fault = Some(format!("{why} {fix}"));
                if self.state.at != At::Open {
                    self.state.at = At::Refused;
                }
            }
            ServerMsg::View { view } => {
                if !take(&mut self.just_refused) && Some(page(&view)) != self.state.view.as_ref().map(page) {
                    self.state.fault = None;
                }
                self.state.view = Some(view);
                self.state.waiting = false;
                if take(&mut self.greeting) {
                    self.state.held = false;
                    for late in take(&mut self.outbox) {
                        self.act(late, send);
                    }
                }
            }
        }
    }

    /// While the room is away, the newest of each kind waits here, and goes out when the room is back.
    fn act(&mut self, msg: ClientMsg, send: &mut Vec<ClientMsg>) {
        self.state.fault = None;
        if self.state.at == At::Open {
            self.state.waiting = true;
            return send.push(msg);
        }
        self.outbox.retain(|m| discriminant(m) != discriminant(&msg));
        self.outbox.push(msg);
        self.state.held = true;
    }
}

/// Which page a view is: its phase, and its round when it has one.
fn page(view: &View) -> (std::mem::Discriminant<View>, &str) {
    let round = match view {
        View::Drawing { round, .. } | View::CoachWaiting { round, .. } | View::Guessing { round, .. } => &round.id,
        View::Revealed { now, .. } => &now.id,
        _ => "",
    };
    (discriminant(view), round)
}
