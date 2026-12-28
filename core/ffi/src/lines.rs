//! Which line leads to which seat, on the coach's device. The core speaks of seats, and only knows who signed what.
//!
//! A `join` has no signature, so anyone near can copy one. So:
//! - The answer to a message goes to the line it came on, and to no other.
//! - Once a seat has signed something, what goes to everyone reaches only the lines on which that seat signed. A line that only
//!   sent a `join` waits. What it missed is kept, and it gets that as soon as the seat signs on it. A copy never can.
//! - A new line never pushes an old one out. Signed messages can be copied too, and the real phone must not lose its line to one.
//!   An old line ends when the app says it is lost.
use nearby::{Sender, To};
use protocol::Seat;

#[derive(Default)]
pub struct Lines {
    all: Vec<Line>,
    /// Seats that signed something on any line, so far.
    known: Vec<Seat>,
}
struct Line {
    id: i64,
    seat: Seat,
    signed: bool,
    kept: Vec<String>,
}

impl Lines {
    /// Where each message goes, in order. `from` is the line the step's own message came on.
    pub fn send(&mut self, from: Option<i64>, sender: Option<Sender>, messages: Vec<(To, String)>) -> Vec<(i64, String)> {
        let mut out = vec![];
        match (from, sender) {
            (Some(id), Some(Sender::Joined(seat))) => match self.find(id, seat) {
                Some(line) => line.kept.clear(), // the answer to this `join` holds all of it
                None => self.all.push(Line { id, seat, signed: false, kept: vec![] }),
            },
            (Some(id), Some(Sender::Signed(seat))) => {
                // A phone joins first on every new line. A line that did not is not a phone's.
                if let Some(line) = self.find(id, seat) {
                    line.signed = true;
                    out.extend(line.kept.drain(..).map(|text| (id, text)));
                    if !self.known.contains(&seat) {
                        self.known.push(seat);
                    }
                }
            }
            _ => {}
        }
        for (to, text) in messages {
            if to != To::All {
                // The core sends to one seat only to answer it.
                out.extend(from.map(|id| (id, text)));
                continue;
            }
            for line in &mut self.all {
                if line.signed || !self.known.contains(&line.seat) {
                    out.push((line.id, text.clone()));
                } else {
                    line.kept.push(text.clone());
                }
            }
        }
        out
    }

    /// The line is gone. Gives the seats that have no line left.
    pub fn lost(&mut self, id: i64) -> Vec<Seat> {
        let (gone, left) = std::mem::take(&mut self.all).into_iter().partition::<Vec<_>, _>(|line| line.id == id);
        self.all = left;
        gone.iter().map(|line| line.seat).filter(|seat| !self.all.iter().any(|line| line.seat == *seat)).collect()
    }

    fn find(&mut self, id: i64, seat: Seat) -> Option<&mut Line> {
        self.all.iter_mut().find(|line| line.id == id && line.seat == seat)
    }
}
