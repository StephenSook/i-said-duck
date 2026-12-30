//! Each cheat on the page is stopped by the real core, and gets through when its one check is taken out.
use serde_json::{Value, json};

fn play(cheat: &str, unchecked: bool) -> Value {
    let mut input: Value = serde_json::from_str(include_str!("../round.json")).unwrap();
    let file = input.as_object_mut().unwrap();
    file.remove("madeUp");
    file.remove("about");
    file.insert("cheat".into(), json!(cheat));
    file.insert("unchecked".into(), json!(unchecked));
    serde_json::from_str(&duck_cheat::play(&input.to_string())).unwrap()
}
fn states(screen: &Value) -> Vec<&str> {
    screen["seats"].as_array().map(|s| s.iter().map(|v| v.as_str().unwrap()).collect()).unwrap_or_default()
}

#[test]
fn peek_gets_no_arrow() {
    let out = play("peek", false);
    assert_eq!(out["gotThrough"], false);
    assert_eq!(out["coach"], json!({ "arrows": [], "fingerprints": 4 }));
    assert!((0..5).all(|i| out["screens"][i]["seats"].is_null()), "{out}");

    let out = play("peek", true);
    assert_eq!(out["gotThrough"], true);
    assert_eq!(out["coach"]["arrows"].as_array().unwrap().len(), 4);
}

#[test]
fn a_changed_arrow_does_not_match() {
    let out = play("change-arrow", false);
    assert_eq!(out["gotThrough"], false, "{out}");
    for i in 0..4 {
        assert_eq!(states(&out["screens"][i]), ["answered", "answered", "answered", "answered", "did-not-match"], "{out}");
        assert_eq!(out["screens"][i]["arrows"].as_array().unwrap().len(), 4);
    }

    let out = play("change-arrow", true);
    assert_eq!(out["gotThrough"], true);
    assert_eq!(out["screens"][0]["arrows"].as_array().unwrap().len(), 5);
}

#[test]
fn a_made_up_lock_is_refused() {
    let out = play("make-up-lock", false);
    assert_eq!(out["gotThrough"], false, "{out}");
    assert_eq!(out["coach"]["arrows"], json!([]));
    assert!(out["screens"][0]["says"].as_str().unwrap().contains("did not sign"), "{out}");
    assert!(out["screens"][4]["says"].as_str().unwrap().contains("does not have your answer"), "{out}");

    let out = play("make-up-lock", true);
    assert_eq!(out["gotThrough"], true, "{out}");
    assert_eq!(out["coach"]["arrows"].as_array().unwrap().len(), 4);
}

#[test]
fn dropping_out_blocks_nobody() {
    let out = play("drop-out", false);
    assert_eq!(out["gotThrough"], false, "{out}");
    for i in 0..4 {
        assert_eq!(states(&out["screens"][i])[4], "locked-not-opened", "{out}");
    }

    let out = play("drop-out", true);
    assert_eq!(out["gotThrough"], true, "{out}");
}

#[test]
fn calling_an_arrow_late_is_not_stopped() {
    let out = play("call-late", false);
    assert_eq!(out["gotThrough"], true, "{out}");
    assert!((0..5).all(|i| states(&out["screens"][i])[2] == "opened-late"), "{out}");
}
