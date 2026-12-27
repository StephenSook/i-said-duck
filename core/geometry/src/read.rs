//! Who reaches the spot, when, and how long the spot stays open once the entry comes.
use crate::shape::{gap, in_spot, metres_to_spot, path_length, point_along};
use crate::{C, fault};
use protocol::{Arrival, Five, Goal, How, Owner, Point, Reading, Seat, Who};
use serde::Deserialize;
use std::f64::consts::PI;

#[derive(Deserialize)]
struct StampAt {
    at: f64,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Arrow {
    seat: Seat,
    path: Vec<Point>,
    leave_at: f64,
    stamp: Option<StampAt>,
    end_level: f64,
    #[serde(default)]
    hold: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Asked {
    answers: Five<Arrow>,
    spot: Vec<Point>,
    goals: Vec<Goal>,
    deadline: f64,
    #[serde(default)]
    spot_level: f64,
}
/// The spot and the entry, which stay the same for every arrow.
struct Place<'a> {
    spot: &'a [Point],
    level: f64,
    deadline: f64,
}

/// Takes `{ answers, spot, goals, deadline, spotLevel }` and gives a Reading, both as in contracts/src/types.ts.
/// Input of another shape gives `{ "fault": "why" }`.
pub fn read_arrows(json: &str) -> String {
    let asked: Asked = match serde_json::from_str(json) {
        Ok(asked) => asked,
        Err(e) => return fault(e),
    };
    let mut answers = asked.answers.0;
    answers.sort_by_key(|a| u8::from(a.seat));
    let place = Place { spot: &asked.spot, level: asked.spot_level, deadline: asked.deadline };
    serde_json::to_string(&reading(&answers, &place, &asked.goals)).unwrap_or_else(fault)
}

fn reading(answers: &[Arrow], place: &Place, goals: &[Goal]) -> Reading {
    let arrivals: Vec<_> = answers.iter().map(|a| place.arrival(a, 0.0)).collect();
    let seats: Vec<_> = arrivals.iter().filter(|a| place.in_time(a.at)).map(|a| a.seat).collect();
    Reading {
        owner: owner_of(seats.len()),
        seats: Five(seats),
        used_ability: Five(answers.iter().filter(|a| place.used(a, 0.0).is_some()).map(|a| a.seat).collect()),
        groups: Five(group_plans(answers, place).into_iter().map(Five).collect()),
        uncovered_for: uncovered_for(answers, &arrivals, place),
        goals_met: meets(answers, place, goals, 0.0),
        sure: is_sure(answers, place, goals),
        arrivals: Five(arrivals),
    }
}

impl Place<'_> {
    /// The second this player first stands in the spot.
    fn reached(&self, a: &Arrow, grow: f64) -> Option<f64> {
        let metres = if a.end_level == self.level { metres_to_spot(&a.path, self.spot, grow) } else { None };
        metres.map(|m| a.leave_at + m / C.run_speed)
    }
    /// The second an ability was used within reach of the spot.
    /// Exactly on the edge of its reach is inside. Walking to that point adds a rounding of about 1e-14 metres, so it gets 1e-9 of room.
    fn used(&self, a: &Arrow, grow: f64) -> Option<f64> {
        let share = a.stamp.as_ref().filter(|_| a.end_level == self.level)?.at.clamp(0.0, 1.0);
        in_spot(&point_along(&a.path, share), self.spot, C.ability_reach + grow + 1e-9).then(|| a.leave_at + (share * path_length(&a.path)) / C.run_speed)
    }
    fn arrival(&self, a: &Arrow, grow: f64) -> Arrival {
        Arrival { seat: a.seat, at: self.reached(a, grow), cleared: self.used(a, 0.0).is_some_and(|at| at <= self.deadline) }
    }
    fn in_time(&self, at: Option<f64>) -> bool {
        at.is_some_and(|at| at <= self.deadline + 1e-9)
    }
    fn owner(&self, answers: &[Arrow], grow: f64) -> Owner {
        owner_of(answers.iter().filter(|a| self.in_time(self.reached(a, grow))).count())
    }
}

fn owner_of(count: usize) -> Owner {
    match count {
        0 => Owner::Nobody,
        1 => Owner::One,
        _ => Owner::Many,
    }
}

/// Open time starts when the entry comes and ends when somebody stands there or has already cleared it.
fn uncovered_for(answers: &[Arrow], arrivals: &[Arrival], place: &Place) -> f64 {
    if arrivals.iter().any(|a| a.cleared) {
        return 0.0;
    }
    let stays: Vec<Seat> = answers.iter().filter(|a| a.end_level == place.level && a.path.last().is_some_and(|end| in_spot(end, place.spot, 0.0))).map(|a| a.seat).collect();
    let covered = arrivals.iter().filter_map(|a| a.at.filter(|&at| at > place.deadline || stays.contains(&a.seat))).fold(place.deadline + C.open_window, f64::min);
    (covered - place.deadline).max(0.0)
}

/// Which of the answers she marked did this plan meet? No arrows at all meets none. Staying put on purpose is an answer.
fn meets(answers: &[Arrow], place: &Place, goals: &[Goal], grow: f64) -> Vec<bool> {
    let answered = answers.iter().any(|a| a.hold || path_length(&a.path) >= C.min_path - 1e-9);
    let used: Vec<f64> = answers.iter().filter_map(|a| place.used(a, grow)).collect();
    let cleared = used.iter().filter(|&&at| at <= place.deadline).count();
    let walked_in = answers.iter().any(|a| place.reached(a, grow).is_some());
    goals
        .iter()
        .map(|g| match (g.how, g.who) {
            (How::Ignore, _) => answered && used.is_empty(),
            (How::GoAround, _) => answered && !walked_in && used.is_empty(),
            (How::ClearWithAbility, Who::One) => cleared == 1,
            (How::ClearWithAbility, Who::Any) => cleared > 0,
        })
        .collect()
}

/// xoshiro128**, seeded by splitmix32. TypeScript uses the same one, so both shake arrows the same way.
struct Random([u32; 4]);
impl Random {
    fn new(mut s: u32) -> Self {
        Self(std::array::from_fn(|_| {
            s = s.wrapping_add(0x9e37_79b9);
            let z = (s ^ (s >> 16)).wrapping_mul(0x21f0_aaad);
            let z = (z ^ (z >> 15)).wrapping_mul(0x735a_2d97);
            z ^ (z >> 15)
        }))
    }
    /// From 0 up to 1, never 1 itself.
    fn next(&mut self) -> f64 {
        let [a, b, c, d] = &mut self.0;
        let out = b.wrapping_mul(5).rotate_left(7).wrapping_mul(9);
        let t = *b << 9;
        *c ^= *a;
        *d ^= *b;
        *b ^= *c;
        *a ^= *d;
        *c ^= t;
        *d = d.rotate_left(11);
        f64::from(out) / 4_294_967_296.0
    }
}

/// Move the far end by up to half a finger. The start stays on the player's dot.
fn shaken(a: &Arrow, next: &mut Random) -> Arrow {
    let angle = next.next() * 2.0 * PI;
    let far = (next.next().sqrt() * C.finger_width) / 2.0;
    let (cos, sin) = (libm::cos(angle), libm::sin(angle));
    let length = Some(path_length(&a.path)).filter(|&l| l != 0.0).unwrap_or(1.0);
    let mut distance = 0.0;
    let mut before = a.path.first();
    let path = a.path.iter().map(|p| {
        distance += before.map_or(0.0, |b| gap(b, p));
        before = Some(p);
        let shift = far * distance / length;
        Point { x: p.x + cos * shift, y: p.y + sin * shift }
    });
    Arrow { path: path.collect(), stamp: None, ..*a }
}

/// False when a spot 1 metre bigger or smaller, or a finger's width of shake, would change what the page says.
fn is_sure(answers: &[Arrow], place: &Place, goals: &[Goal]) -> bool {
    let said = |grow| (place.owner(answers, grow), meets(answers, place, goals, grow));
    let plain = said(0.0);
    if said(C.spot_slack) != plain || said(-C.spot_slack) != plain {
        return false;
    }
    let mut next = Random::new(C.seed);
    let changed = (0..C.shakes).filter(|_| place.owner(&answers.iter().map(|a| shaken(a, &mut next)).collect::<Vec<_>>(), 0.0) != plain.0).count();
    changed as f64 / f64::from(C.shakes) <= C.unsure_above
}

struct Plan {
    seat: Seat,
    level: f64,
    end: Option<Point>,
    from: Option<Point>,
    hold: bool,
    done: f64,
    used: bool,
}
impl Plan {
    /// The same way in to the same place, at about the same time, with the same choice about the ability at the spot.
    fn same(&self, o: &Plan) -> bool {
        let near = |a: Option<Point>, b: Option<Point>, metres: f64| a.zip(b).map(|(a, b)| gap(&a, &b) <= metres);
        o.hold == self.hold
            && o.used == self.used
            && (self.hold
                || near(o.end, self.end, C.same_plan.metres) == Some(true)
                    && o.level == self.level
                    && near(o.from, self.from, C.same_plan.metres * 2.0) != Some(false)
                    && (o.done - self.done).abs() <= C.same_plan.seconds)
    }
}

/// Where this path is a set distance before its end. The way in matters: the same place from the other side is another plan.
/// A walk shorter than that has no way in, because its side is only where the player stood.
fn way_in(path: &[Point]) -> Option<Point> {
    let length = path_length(path);
    (length > C.same_plan.way_in).then(|| point_along(path, (length - C.same_plan.way_in) / length))
}

fn group_plans(answers: &[Arrow], place: &Place) -> Vec<Vec<Seat>> {
    let mut groups: Vec<Vec<Plan>> = vec![];
    for a in answers {
        let plan = Plan {
            seat: a.seat,
            level: a.end_level,
            end: a.path.last().copied(),
            from: way_in(&a.path),
            hold: a.hold,
            done: a.leave_at + path_length(&a.path) / C.run_speed,
            used: place.used(a, 0.0).is_some(),
        };
        match groups.iter_mut().find(|g| g.iter().all(|o| plan.same(o))) {
            Some(home) => home.push(plan),
            None => groups.push(vec![plan]),
        }
    }
    let mut seats: Vec<Vec<Seat>> = groups.into_iter().map(|g| g.into_iter().map(|p| p.seat).collect()).collect();
    seats.sort_by_key(|g| (std::cmp::Reverse(g.len()), u8::from(g[0])));
    seats
}
