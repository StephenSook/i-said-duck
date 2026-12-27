//! A few answers worked out by hand. The full comparison with TypeScript is in core/wasm.
use geometry::{check_draft, reach_ring, read_arrows};
use serde_json::{Value, json};

fn number(name: &str) -> f64 {
    serde_json::from_str::<Value>(include_str!("../../../contracts/constants.json")).unwrap()[name].as_f64().unwrap()
}
/// A round of 30 seconds.
fn limits() -> String {
    json!({ "topSpeed": number("topSpeed"), "roundEndsAt": 30 }).to_string()
}

fn read(answers: Value, deadline: f64) -> Value {
    let spot = json!([{ "x": 20, "y": 0 }, { "x": 26, "y": 0 }, { "x": 26, "y": 6 }, { "x": 20, "y": 6 }]);
    let goals = json!([{ "who": "one", "how": "clear-with-ability", "grade": "best" }]);
    serde_json::from_str(&read_arrows(&json!({ "answers": answers, "spot": spot, "goals": goals, "deadline": deadline }).to_string())).unwrap()
}
fn arrow(seat: u8, end: [f64; 2], stamp: Value) -> Value {
    json!({ "seat": seat, "roundId": "r", "path": [{ "x": 2, "y": 3 }, { "x": end[0], "y": end[1] }], "leaveAt": 0, "stamp": stamp, "endLevel": 0 })
}

#[test]
fn one_two_or_nobody_and_when() {
    let (first, second) = (arrow(1, [23.0, 3.0], Value::Null), arrow(2, [23.0, 3.0], Value::Null));
    let one = read(json!([first]), 10.0);
    assert_eq!((&one["owner"], &one["sure"], &one["groups"]), (&json!("one"), &json!(true), &json!([[1]])));
    assert!((one["arrivals"][0]["at"].as_f64().unwrap() - 18.0 / number("runSpeed")).abs() < 1e-9);
    assert_eq!(read(json!([second, first]), 10.0)["seats"], json!([1, 2]));
    let late = read(json!([first]), 18.0 / number("runSpeed") - 1.0);
    assert_eq!(late["owner"], "nobody");
    assert!((late["uncoveredFor"].as_f64().unwrap() - 1.0).abs() < 1e-9);
}

/// Seat 2 of round 2084 with seed 2. The path ends 2 metres under this square, so a reach of 3, less 1, still gets there.
/// Adding up the steps lands about 7e-15 metres too far, and TypeScript says no.
#[test]
fn an_ability_used_exactly_at_the_edge_of_its_reach_counts() {
    let path = json!([[44.5, 0.5], [44.5, 2], [4, 3], [5, 16.5], [38, -2.5], [35, 13.5], [21, 8]]);
    let path: Vec<Value> = path.as_array().unwrap().iter().map(|p| json!({ "x": p[0], "y": p[1] })).collect();
    let mut one = arrow(2, [0.0, 0.0], json!({ "ability": "Drone", "at": 1 }));
    one["path"] = json!(path);
    one["leaveAt"] = json!(3.5);
    assert_eq!(read(json!([one]), 9.5)["sure"], true);
}

#[test]
fn a_drawing_gets_one_of_five_words() {
    let word = |path: Value, leave_at: f64| check_draft(&json!({ "path": path, "leaveAt": leave_at, "stamp": null, "endLevel": 0 }).to_string(), &limits());
    let line = json!([{ "x": 0, "y": 0 }, { "x": 100, "y": 0 }]);
    let loops: Vec<Value> = (0..120).map(|i| f64::from(i) / 3.0).map(|a| json!({ "x": a.cos(), "y": a.sin() })).collect();
    assert_eq!(word(line.clone(), 0.0), "ok");
    assert_eq!(word(line, 20.0), "too-far");
    assert_eq!(word(json!([{ "x": 0, "y": 0 }]), 0.0), "too-short");
    assert_eq!(word(json!(loops), 0.0), "scribble");
    assert_eq!(word(json!([]), 0.0), "empty");
    assert_eq!(check_draft("not json", "{}"), "empty");
}

#[test]
fn the_ring_shrinks_to_the_dot_and_bad_input_is_named() {
    let ring = |leave_at| serde_json::from_str::<Vec<Value>>(&reach_ring(r#"{"x":3,"y":4}"#, leave_at, &limits())).unwrap();
    assert_eq!(ring(0.0)[0], json!({ "x": 3.0 + 30.0 * number("topSpeed"), "y": 4.0 }));
    assert!(ring(30.0).iter().all(|p| *p == json!({ "x": 3.0, "y": 4.0 })));
    assert!(reach_ring("{}", 0.0, "{}").contains("fault"));
    assert!(read_arrows("{}").contains("fault"));
}
