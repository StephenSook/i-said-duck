//! The arrow reader. It must agree with reader/ts/read.ts, which came first. Every number that decides something
//! is read from contracts/constants.json. The tiny ones here, like 1e-9, only absorb rounding, and match the TypeScript.
mod draft;
mod read;
mod shape;

use serde::Deserialize;
use std::sync::LazyLock;

pub use draft::{check_draft, reach_ring};
pub use read::read_arrows;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Constants {
    run_speed: f64,
    finger_width: f64,
    shakes: u32,
    unsure_above: f64,
    seed: u32,
    spot_slack: f64,
    ability_reach: f64,
    open_window: f64,
    same_plan: SamePlan,
    min_path: f64,
    scribble: Scribble,
    max_points: usize,
    max_coordinate: f64,
    ring_points: u32,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SamePlan {
    metres: f64,
    seconds: f64,
    way_in: f64,
}
#[derive(Deserialize)]
struct Scribble {
    turns: f64,
    ratio: f64,
}
static C: LazyLock<Constants> = LazyLock::new(|| serde_json::from_str(include_str!("../../../contracts/constants.json")).expect("constants.json"));

/// What went wrong, as JSON. Only input that is not JSON of the right shape ends here.
fn fault(why: impl std::fmt::Display) -> String {
    serde_json::json!({ "fault": why.to_string() }).to_string()
}
