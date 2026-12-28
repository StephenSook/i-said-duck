use crate::{DuckError, hold, number, read, write};
use protocol::{ClientMsg, Watcher, encode_client_msg};
use room_client::{Event, RoomClient};
use std::sync::Mutex;

#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum At {
    Joining,
    Open,
    /// The line dropped, and the phone is trying again.
    Left,
    NoRoom,
    Refused,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum Role {
    Player { seat: i32 },
    Coach,
    Screen,
}

/// Everything a screen in a server room may show, after each step.
#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct ServerState {
    pub at: At,
    pub role: Option<Role>,
    /// Keep this on the phone, and hand it in to come back after a drop.
    pub token: Option<String>,
    /// The contract's `View`.
    pub view_json: Option<String>,
    pub fault: Option<String>,
    /// Something was sent and the room has not answered yet.
    pub waiting: bool,
    /// Something is kept here until the room is back.
    pub held: bool,
    /// Send all of these, in this order. They are given once.
    pub send: Vec<String>,
}

/// One device's end of a room on our server.
#[derive(uniffi::Object)]
pub struct ServerRoom(Mutex<RoomClient>);

#[uniffi::export]
impl ServerRoom {
    #[uniffi::constructor]
    pub fn new(seat_code: Option<String>, token: Option<String>) -> Self {
        Self(Mutex::new(RoomClient::new(seat_code, token)))
    }
    /// The line is up. The core says hello.
    pub fn opened(&self) -> Result<ServerState, DuckError> {
        self.step(Event::Opened)
    }
    pub fn heard(&self, json: String) -> Result<ServerState, DuckError> {
        self.step(Event::Heard(json))
    }
    /// The player or the coach did this. `client_msg_json` is the contract's `ClientMsg`, and never a `hello`.
    pub fn act(&self, client_msg_json: String) -> Result<ServerState, DuckError> {
        match read(&client_msg_json)? {
            ClientMsg::Hello(_) => Err(DuckError::Unreadable { why: "the core says hello by itself".into() }),
            msg => self.step(Event::Do(msg)),
        }
    }
    pub fn dropped(&self) -> Result<ServerState, DuckError> {
        self.step(Event::Dropped)
    }
    pub fn room_gone(&self) -> Result<ServerState, DuckError> {
        self.step(Event::RoomGone)
    }
}

impl ServerRoom {
    fn step(&self, event: Event) -> Result<ServerState, DuckError> {
        let state = hold(&self.0)?.apply(event);
        Ok(ServerState {
            at: match state.at {
                room_client::At::Joining => At::Joining,
                room_client::At::Open => At::Open,
                room_client::At::Left => At::Left,
                room_client::At::NoRoom => At::NoRoom,
                room_client::At::Refused => At::Refused,
            },
            role: state.role.map(|role| match role {
                protocol::Role::Player(seat) => Role::Player { seat: number(seat) },
                protocol::Role::Watcher(Watcher::Coach) => Role::Coach,
                protocol::Role::Watcher(Watcher::Screen) => Role::Screen,
            }),
            token: state.key,
            view_json: state.view.as_ref().map(write),
            fault: state.fault,
            waiting: state.waiting,
            held: state.held,
            send: state.send.iter().map(encode_client_msg).collect(),
        })
    }
}
