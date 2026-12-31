//! The same files contracts/src/parse.test.ts reads.
use protocol::{
    ClientMsg, Draft, Goal, NearbyMsg, Places, Round, Seat, commit_bytes, encode_client_msg, encode_nearby_msg, lock_bytes, parse_nearby_msg, parse_server_msg, seal_bytes,
};
use serde_json::{Value, json};
use std::{fs, path::Path};

fn read(name: &str) -> Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../contracts/fixtures").join(name);
    let file: Value = serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap();
    assert_eq!(file["madeUp"], true, "{name} must say it is made up");
    file
}
fn all(who: &str) -> Vec<(String, Value)> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../contracts/fixtures").join(who);
    let names = fs::read_dir(dir).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap());
    let files: Vec<_> = names.map(|n| (n.clone(), read(&format!("{who}/{n}"))["msg"].take())).collect();
    assert!(files.len() > 10);
    files
}
/// JavaScript has one kind of number, so 5 and 5.0 are the same.
fn same(v: &Value) -> Value {
    match v {
        Value::Number(n) => json!(n.as_f64()),
        Value::Array(list) => list.iter().map(same).collect(),
        Value::Object(o) => o.iter().map(|(k, v)| (k.clone(), same(v))).collect::<serde_json::Map<_, _>>().into(),
        other => other.clone(),
    }
}
/// The path to every object inside a message.
fn objects(v: &Value, at: String, out: &mut Vec<String>) {
    match v {
        Value::Object(o) => {
            out.push(at.clone());
            o.iter().for_each(|(k, v)| objects(v, format!("{at}/{k}"), out));
        }
        Value::Array(list) => list.iter().enumerate().for_each(|(i, v)| objects(v, format!("{at}/{i}"), out)),
        _ => {}
    }
}
fn server(msg: &Value) -> Result<Value, String> {
    parse_server_msg(&msg.to_string()).map(|m| serde_json::to_value(m).unwrap())
}
fn client(msg: &Value) -> Result<Value, String> {
    let read: ClientMsg = serde_json::from_value(msg.clone()).map_err(|e| e.to_string())?;
    Ok(serde_json::from_str(&encode_client_msg(&read)).unwrap())
}
fn nearby(msg: &Value) -> Result<Value, String> {
    parse_nearby_msg(&msg.to_string()).map(|m| serde_json::from_str(&encode_nearby_msg(&m)).unwrap())
}
fn changed(msg: &Value, at: &str, change: impl Fn(&mut serde_json::Map<String, Value>)) -> Value {
    let mut copy = msg.clone();
    change(copy.pointer_mut(at).unwrap().as_object_mut().unwrap());
    copy
}

#[test]
fn every_example_reads_back_the_same_and_an_extra_or_missing_field_is_refused() {
    type Read = fn(&Value) -> Result<Value, String>;
    for (who, read) in [("client", client as Read), ("server", server as Read), ("nearby", nearby as Read)] {
        for (name, msg) in all(who) {
            assert_eq!(same(&read(&msg).unwrap_or_else(|e| panic!("{name}: {e}"))), same(&msg), "{name}");
            let mut places = vec![];
            objects(&msg, String::new(), &mut places);
            for at in places {
                assert!(read(&changed(&msg, &at, |o| drop(o.insert("isCoach".into(), true.into())))).is_err(), "{name} {at} took an extra field");
                for key in msg
                    .pointer(&at)
                    .unwrap()
                    .as_object()
                    .unwrap()
                    .keys()
                    .filter(|k| !["strokeMs", "hold", "feel", "feelCount"].contains(&k.as_str()) && !(who == "server" && *k == "coachReading"))
                {
                    assert!(read(&changed(&msg, &at, |o| drop(o.remove(key)))).is_err(), "{name} {at} did without {key}");
                }
            }
        }
    }
}

#[test]
fn the_writing_page_may_say_who_is_in_and_what_the_coach_can_still_pick() {
    let full = read("new-code/view-writing-seats.json")["msg"].take();
    assert_eq!(same(&server(&full).unwrap()), same(&full));
    for key in ["seats", "habits"] {
        assert!(server(&changed(&full, "/view", |o| drop(o.remove(key)))).is_ok(), "an older room sends no {key}");
        assert!(server(&changed(&full, "/view", |o| drop(o.insert(key.into(), Value::Null)))).is_err(), "{key} is a list or not there");
    }
    for bad in [json!([6]), json!([1, 2, 3, 4, 5, 1])] {
        assert!(server(&changed(&full, "/view", |o| drop(o.insert("seats".into(), bad.clone())))).is_err(), "{bad}");
    }
}

#[test]
fn values_out_of_range_are_refused() {
    let drawing = &read("server/view-drawing-locked.json")["msg"];
    let revealed = &read("server/view-revealed.json")["msg"];
    let coach = &read("server/view-coach-waiting.json")["msg"];
    for (msg, at, key, bad) in [
        (drawing, "/view/mine", "seat", json!(6)),
        (drawing, "/view/mine", "leaveAt", json!(-1)),
        (drawing, "/view/mine", "leaveAt", json!(601)),
        (drawing, "/view/mine", "endLevel", json!(10)),
        (drawing, "/view/mine", "hold", json!(false)),
        (drawing, "/view/mine", "hold", json!(true)),
        (drawing, "/view/mine", "strokeMs", json!([-1])),
        (drawing, "/view/mine", "path", json!(vec![json!({"x": 0, "y": 0}); 601])),
        (drawing, "/view/mine/path/0", "x", json!(1e9)),
        (drawing, "/view/mine", "stamp", json!({"ability": "", "at": 0.5})),
        (drawing, "/view/mine", "stamp", json!({"ability": " \u{feff}", "at": 0.5})),
        (drawing, "/view/mine", "stamp", json!({"ability": "🦆".repeat(71), "at": 0.5})),
        (drawing, "/view", "myReason", json!({"word": "", "basis": "chose-it"})),
        (drawing, "/view/round/scene", "schema", json!(2)),
        (revealed, "/view/now", "seats", json!([])),
        (revealed, "/view/now/reading", "seats", json!([1, 2, 3, 4, 5, 1])),
        (revealed, "/view/now/habit", "range", json!([0, 2])),
        (revealed, "/view/now", "coachReading", json!(null)),
        (revealed, "/view/now", "coachReading", json!([1, 1])),
        (revealed, "/view/now", "coachReading", json!([6])),
        (revealed, "/view/now", "coachReading", json!("sure")),
        (revealed, "/view/now", "feelCount", json!(null)),
        (revealed, "/view/now", "feelCount", json!({"sure": 6, "guessing": 0})),
        (revealed, "/view/now", "feelCount", json!({"sure": 1})),
        (revealed, "/view/now", "feelCount", json!({"sure": 1, "guessing": 0, "seats": [1]})),
        (drawing, "/view", "myReason", json!({"word": "low", "basis": "chose-it", "feel": "maybe"})),
        (drawing, "/view", "myReason", json!({"word": "low", "basis": "chose-it", "feel": null})),
        (coach, "/view", "lockedCount", json!(6)),
        (coach, "/view/habit/boxes/0", "part", json!("later")),
    ] {
        assert!(server(msg).is_ok());
        assert!(server(&changed(msg, at, |o| drop(o.insert(key.into(), bad.clone())))).is_err(), "{at}/{key} = {bad}");
    }
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap()
}
fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[test]
fn seal_bytes_match_the_shared_file() {
    let file = read("seal.json");
    for c in file["cases"].as_array().unwrap() {
        let goals: Vec<Goal> = serde_json::from_value(c["goals"].clone()).unwrap();
        assert_eq!(hex(&seal_bytes(text(c, "room"), text(c, "round"), text(c, "wording"), &goals, text(c, "salt"))), text(c, "hex"), "{}", c["about"]);
    }
}

fn commit(c: &Value) -> String {
    let draft: Draft = serde_json::from_str(&c["draft"].to_string()).unwrap();
    let seat: Seat = serde_json::from_value(c["seat"].clone()).unwrap();
    hex(&commit_bytes(text(c, "room"), text(c, "round"), text(c, "wording"), seat, text(c, "key"), &draft, text(c, "secret")))
}

#[test]
fn commit_bytes_match_the_shared_file() {
    for c in read("commit.json")["cases"].as_array().unwrap() {
        assert_eq!(commit(c), text(c, "hex"), "{}", c["about"]);
    }
}

#[test]
fn nan_and_infinity_never_reach_the_commit() {
    let draft = r#"{"path":[{"x":1,"y":1}],"leaveAt":1,"stamp":{"ability":"smoke","at":1},"endLevel":1,"strokeMs":[1]}"#;
    assert!(serde_json::from_str::<Draft>(draft).is_ok());
    for field in [r#""x":1"#, r#""y":1"#, r#""leaveAt":1"#, r#""at":1"#, r#""endLevel":1"#, r#""strokeMs":[1"#] {
        for bad in ["NaN", "Infinity", "-Infinity", "1e999", "-1e999", "null", "\"NaN\""] {
            let json = draft.replace(field, &format!("{}{bad}", field.strip_suffix('1').unwrap()));
            assert_ne!(json, draft);
            assert!(serde_json::from_str::<Draft>(&json).is_err(), "{json}");
        }
    }
    // A draft built by hand skips the reading, so the function stops as well.
    for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let mut by_hand: Draft = serde_json::from_str(draft).unwrap();
        by_hand.stroke_ms = Some(vec![bad]);
        let seat = Seat::try_from(1).unwrap();
        assert!(std::panic::catch_unwind(|| commit_bytes("", "", "", seat, "", &by_hand, "")).is_err(), "{bad}");
    }
}

#[test]
fn every_part_changes_the_commit() {
    let first = &read("commit.json")["cases"][0];
    let mut seen = vec![commit(first)];
    for (at, key, other) in [
        ("", "room", json!("room-")),
        ("", "round", json!("1round-1")),
        ("", "wording", json!("Other words.")),
        ("", "seat", json!(2)),
        ("", "key", json!("other")),
        ("", "secret", json!("other")),
        ("/draft", "path", json!([{"x": 1, "y": 2}])),
        ("/draft", "leaveAt", json!(1.0000000000000002)),
        ("/draft", "stamp", json!({"ability": "smoke", "at": 0})),
        ("/draft", "stamp", json!({"ability": "smoke", "at": 1})),
        ("/draft", "endLevel", json!(-1)),
        ("/draft", "strokeMs", json!([])),
        ("/draft", "strokeMs", json!([0])),
        ("/draft", "hold", json!(true)),
    ] {
        let bytes = commit(&changed(first, at, |o| drop(o.insert(key.into(), other.clone()))));
        assert!(!seen.contains(&bytes), "{at}/{key} = {other} did not change the bytes");
        seen.push(bytes);
    }
}

#[test]
fn every_part_changes_the_lock_and_its_label_comes_first() {
    let NearbyMsg::Round { round } = parse_nearby_msg(&read("nearby/round.json")["msg"].to_string()).unwrap() else { panic!() };
    let seat = |n: u8| Seat::try_from(n).unwrap();
    let keys: Places = std::array::from_fn(|i| Some(format!("key-{i}")));
    let lock = |room: &str, coach: &str, keys: &Places, round: &Round, n: u8, hash: &str| lock_bytes(room, coach, keys, round, seat(n), hash);
    let first = lock("room", "coach", &keys, &round, 1, "hash");
    assert!(first.starts_with(b"\0\0\0\x0bduck-lock-1"));
    let mut seen = vec![first];
    let with = |change: &dyn Fn(&mut Round)| {
        let mut other = round.clone();
        change(&mut other);
        lock("room", "coach", &keys, &other, 1, "hash")
    };
    let mut moved = keys.clone();
    moved[4] = None;
    for bytes in [
        lock("room-", "coach", &keys, &round, 1, "hash"),
        lock("room", "coach-", &keys, &round, 1, "hash"),
        lock("room", "coach", &moved, &round, 1, "hash"),
        lock("room", "coach", &keys, &round, 2, "hash"),
        lock("room", "coach", &keys, &round, 1, "hash-"),
        with(&|r| r.id += "-"),
        with(&|r| r.wording += "-"),
        with(&|r| r.seal_hash += "-"),
        with(&|r| r.scene.players[0].x += 1.0),
    ] {
        assert!(!seen.contains(&bytes));
        seen.push(bytes);
    }
}
