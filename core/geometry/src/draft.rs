//! Is this a drawing we can use, and how far could this player get?
use crate::shape::{bounds, path_length};
use crate::{C, fault};
use protocol::Point;
use serde::Deserialize;
use std::f64::consts::PI;

// A page can send anything. A missing or broken number is read as none, so the answer is "empty" and not a crash.
#[derive(Deserialize)]
struct LoosePoint {
    x: Option<f64>,
    y: Option<f64>,
}
#[derive(Deserialize)]
struct LooseStamp {
    at: Option<f64>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LooseDraft {
    path: Vec<LoosePoint>,
    leave_at: Option<f64>,
    stamp: Option<LooseStamp>,
    #[serde(default)]
    hold: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Limits {
    top_speed: f64,
    round_ends_at: f64,
}

/// `ok`, `empty`, `too-short`, `scribble` or `too-far`. `empty` also covers anything that is not a real drawing.
pub fn check_draft(draft_json: &str, limits_json: &str) -> String {
    match (serde_json::from_str(draft_json), serde_json::from_str(limits_json)) {
        (Ok(draft), Ok(limits)) => usable(&draft, &limits),
        _ => "empty",
    }
    .into()
}

fn usable(d: &LooseDraft, limits: &Limits) -> &'static str {
    let between = |n: Option<f64>, low: f64, high: f64| n.filter(|n| (low..=high).contains(n));
    let metres = |n| between(n, -C.max_coordinate, C.max_coordinate);
    let Some(leave_at) = between(d.leave_at, 0.0, limits.round_ends_at) else { return "empty" };
    if d.path.is_empty() || d.path.len() > C.max_points || d.stamp.as_ref().is_some_and(|s| between(s.at, 0.0, 1.0).is_none()) {
        return "empty";
    }
    let Some(path) = d.path.iter().map(|p| Some(Point { x: metres(p.x)?, y: metres(p.y)? })).collect::<Option<Vec<_>>>() else { return "empty" };
    if d.hold {
        return if path.len() == 1 && leave_at == 0.0 { "ok" } else { "empty" };
    }
    let length = path_length(&path);
    if length < C.min_path - 1e-9 {
        "too-short"
    } else if is_scribble(&path, length) {
        "scribble"
    } else if length > reach_radius(leave_at, limits) {
        "too-far"
    } else {
        "ok"
    }
}

fn is_scribble(path: &[Point], length: f64) -> bool {
    let [left, right, top, bottom] = bounds(path);
    let size = libm::hypot(right - left, bottom - top);
    let turned = path.windows(3).fold(0.0, |sum, p| {
        let (ux, uy) = (p[1].x - p[0].x, p[1].y - p[0].y);
        let (vx, vy) = (p[2].x - p[1].x, p[2].y - p[1].y);
        sum + libm::atan2(ux * vy - uy * vx, ux * vx + uy * vy).abs()
    });
    turned > C.scribble.turns * 2.0 * PI && length > C.scribble.ratio * size
}

fn reach_radius(leave_at: f64, limits: &Limits) -> f64 {
    limits.top_speed * (limits.round_ends_at - leave_at.max(0.0)).max(0.0)
}

/// How far a player could get if they left at this second, as a ring of points. It starts to the right and goes round towards y down.
pub fn reach_ring(start_json: &str, leave_at: f64, limits_json: &str) -> String {
    let (start, limits) = match (serde_json::from_str::<Point>(start_json), serde_json::from_str::<Limits>(limits_json)) {
        (Ok(start), Ok(limits)) => (start, limits),
        (Err(e), _) | (_, Err(e)) => return fault(e),
    };
    let radius = reach_radius(leave_at, &limits);
    let ring = (0..C.ring_points).map(|i| {
        let angle = 2.0 * PI * f64::from(i) / f64::from(C.ring_points);
        Point { x: start.x + radius * libm::cos(angle), y: start.y + radius * libm::sin(angle) }
    });
    serde_json::to_string(&ring.collect::<Vec<_>>()).unwrap_or_else(fault)
}
