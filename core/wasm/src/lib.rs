//! The arrow reader for the web. Everything goes in and out as JSON text, the same as on the phones.
use wasm_bindgen::prelude::wasm_bindgen;

#[wasm_bindgen]
pub fn read_arrows(json: &str) -> String {
    geometry::read_arrows(json)
}

#[wasm_bindgen]
pub fn check_draft(draft_json: &str, limits_json: &str) -> String {
    geometry::check_draft(draft_json, limits_json)
}

#[wasm_bindgen]
pub fn reach_ring(start_json: &str, leave_at: f64, limits_json: &str) -> String {
    geometry::reach_ring(start_json, leave_at, limits_json)
}
