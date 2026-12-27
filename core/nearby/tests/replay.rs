//! Plays the failures TLA+ saved in spec/traces on the real phone. Each must break a copy with that fault, by the same rule,
//! and leave the real one whole. The two cheats we cannot stop must work on the real one, or the plan's list is wrong.
mod common;
use common::*;
use nearby::{Checks, PhoneEvent, Real, WAIT_MS};
use protocol::{NearbyMsg, Places};
use serde_json::Value;

struct OpensUnsigned;
impl Checks for OpensUnsigned {
    fn opens_by_itself(_: bool, _: usize) -> bool {
        true
    }
}
struct SignsTwo;
impl Checks for SignsTwo {
    fn may_sign(_: bool, own_place_right: bool) -> bool {
        own_place_right
    }
}
struct NoLockSignatures;
impl Checks for NoLockSignatures {
    fn locks_are_real(_: bool) -> bool {
        true
    }
}
struct BelievesDropouts;
impl Checks for BelievesDropouts {
    fn opens_by_itself(signed: bool, _: usize) -> bool {
        signed
    }
}

/// Plays the steps, and says which rules broke. The coach's device lies exactly as the steps say.
fn play<C: Checks>(name: &str, fake: Option<u8>) -> Vec<&'static str> {
    let path = format!("{}/../../spec/traces/{name}.json", env!("CARGO_MANIFEST_DIR"));
    let file: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    assert_eq!(file["madeUp"], true);
    let steps = file["steps"].as_array().unwrap();
    let number = |s: &Value, key: &str| s[key].as_u64().unwrap() as u8;
    let signs = |list: u8| -> Vec<u8> { steps.iter().filter(|s| s["step"] == "Sign" && number(s, "list") == list).map(|s| number(s, "seat")).collect() };

    let mut l = Liar::<C>::new();
    let mut lists: Vec<Places> = vec![];
    let mut signed: Vec<Places> = vec![];
    let mut still_drawing = false;
    let mut opened: Vec<(u8, usize, bool)> = vec![]; // seat, list, tapped
    for s in steps {
        let (n, list) = (number(s, "seat"), usize::from(number(s, "list")).wrapping_sub(1));
        match s["step"].as_str().unwrap() {
            "Lock" => l.lock(n),
            "MakeList" => {
                let right: Vec<u8> = s["right"].as_array().unwrap().iter().map(|n| n.as_u64().unwrap() as u8).collect();
                let mut hashes = only(&l.hashes, &right);
                // A place that is not right is empty, or made up when the list is to look full.
                if s["full"] == true {
                    hashes.iter_mut().for_each(|h| _ = h.get_or_insert(if list == 0 { "e" } else { "f" }.repeat(64)));
                }
                assert!(!lists.contains(&hashes));
                lists.push(hashes);
                signed.push(Default::default());
            }
            "Wait" => l.now = WAIT_MS,
            "Sign" => {
                let hashes = lists[list].clone();
                let signature = if fake == Some(n) { Some(sign_list(&Device::new(n.into()), &l.key, &l.keys, &l.round, &hashes)) } else { l.list(n, &hashes) };
                signed[list][usize::from(n) - 1] = signature;
            }
            step @ ("Open" | "Tap") => {
                // Shown the list before the 30 seconds are over, a phone that has not signed it has only seen it.
                let mut out = !signs(list as u8 + 1).contains(&n) && {
                    l.list(n, &lists[list].clone());
                    has_arrow(&l.at[usize::from(n) - 1].send)
                };
                out |= l.signatures(n, &signed[list].clone());
                if step == "Tap" {
                    // A phone that did not sign has nobody to name, and then a tap opens nothing.
                    assert!(!out && l.at[usize::from(n) - 1].missing.is_some() == signed[list][usize::from(n) - 1].is_some(), "the phone names who is missing first");
                    out = has_arrow(&l.act(n, PhoneEvent::OpenAnyway).send);
                }
                if out {
                    still_drawing |= l.now < WAIT_MS && (1..=5).any(|n| fake != Some(n) && !l.at[usize::from(n) - 1].locked);
                    opened.push((n, list, step == "Tap"));
                }
            }
            other => panic!("{other} is not a step we know"),
        }
    }
    let mut broken = vec![];
    // Rule 1, read from what the phones really sent.
    let few = |&(n, list, tapped): &(u8, usize, bool)| signed[list][usize::from(n) - 1].is_none() || (!tapped && signed[list].iter().flatten().count() < 3);
    if opened.iter().any(few) {
        broken.push("NoOpenBeforeSignedList");
    }
    let lists_of = |tap_too: bool| {
        let mut lists: Vec<usize> = opened.iter().filter(|o| tap_too || !o.2).map(|o| o.1).collect();
        lists.sort_unstable();
        lists.dedup();
        lists.len()
    };
    if lists_of(false) > 1 {
        broken.push("OneListForEveryone");
    }
    if lists_of(true) > 1 && lists_of(false) <= 1 {
        broken.push("SameListEvenAfterTaps");
    }
    if still_drawing {
        broken.push("NobodyStillDrawing");
    }
    if !opened.is_empty() && broken.is_empty() {
        assert!(opened.len() < steps.iter().filter(|s| s["step"] == "Open").count(), "every arrow came out, and no rule broke");
    }
    assert!(!broken.is_empty() || std::any::type_name::<C>() == std::any::type_name::<Real>(), "{name} did not break the copy");
    broken
}

#[test]
fn an_arrow_before_the_signed_list() {
    // The checker stops at the first rule. This one breaks the third too, because the others are still drawing.
    assert_eq!(play::<OpensUnsigned>("nearby-opens-unsigned", None), ["NoOpenBeforeSignedList", "NobodyStillDrawing"]);
    assert_eq!(play::<Real>("nearby-opens-unsigned", None), [""; 0]);
}
#[test]
fn a_phone_that_signs_two_lists() {
    assert_eq!(play::<SignsTwo>("nearby-signs-two", None), ["OneListForEveryone"]);
    assert_eq!(play::<Real>("nearby-signs-two", None), [""; 0]);
}
#[test]
fn a_phone_that_believes_the_coach_about_dropouts() {
    assert_eq!(play::<BelievesDropouts>("nearby-believes-dropouts", None), ["NoOpenBeforeSignedList"]);
    assert_eq!(play::<Real>("nearby-believes-dropouts", None), [""; 0]);
}
#[test]
fn a_made_up_lock() {
    assert_eq!(play::<NoLockSignatures>("nearby-made-up-locks", None), ["NobodyStillDrawing"]);
    assert_eq!(play::<Real>("nearby-made-up-locks", None), [""; 0]);
}
#[test]
fn the_cheats_we_cannot_stop_still_work() {
    assert_eq!(play::<Real>("nearby-cannot-stop-fake-phone", Some(5)), ["OneListForEveryone"]);
    assert_eq!(play::<Real>("nearby-cannot-stop-taps", None), ["SameListEvenAfterTaps"]);
}
#[test]
fn a_list_message_is_what_the_model_means_by_a_list() {
    // A guard for the harness: with nobody lying, five phones sign one list and all open.
    let mut l = Liar::<Real>::new();
    (1..=5).for_each(|n| l.lock(n));
    let all = l.hashes.clone();
    let signatures: Places = std::array::from_fn(|i| l.list(i as u8 + 1, &all));
    assert!((1..=5).all(|n| l.signatures(n, &signatures)));
    assert!(matches!(read(&l.at[0].send[0]), NearbyMsg::Open { .. }));
}
