use protocol::{ClientMsg, Hello};
use room_client::{At, Event, RoomClient};
use serde_json::Value;

fn example(name: &str) -> Event {
    let path = format!("{}/../../contracts/fixtures/server/{name}.json", env!("CARGO_MANIFEST_DIR"));
    let file: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    Event::Heard(file["msg"].to_string())
}
fn welcome() -> Event {
    Event::Heard(r#"{"type":"welcome","role":1,"token":"key-1"}"#.into())
}
fn code() -> ClientMsg {
    ClientMsg::Hello(Hello::Seat { seat_code: "code-1".into() })
}
fn key() -> ClientMsg {
    ClientMsg::Hello(Hello::Key { token: "key-1".into() })
}
fn reveal(round: &str) -> ClientMsg {
    ClientMsg::Reveal { round_id: round.into() }
}
fn phone() -> RoomClient {
    RoomClient::new(Some("code-1".into()), None)
}

#[test]
fn a_phone_joins_with_its_code_and_comes_back_with_its_key() {
    let mut p = phone();
    assert_eq!(p.apply(Event::Opened).send, [code()]);
    assert_eq!(p.apply(Event::Dropped).at, At::Left);
    assert_eq!(p.apply(Event::Opened).send, [code()], "no key came, so the code is asked again");
    let s = p.apply(welcome());
    assert_eq!((s.at, s.key.as_deref(), s.send), (At::Open, Some("key-1"), vec![key()]));
    p.apply(example("view-drawing"));
    let s = p.apply(Event::Dropped);
    assert!(s.at == At::Left && s.view.is_some() && s.send.is_empty());
    assert_eq!(p.apply(Event::Opened).send, [key()]);
}

#[test]
fn what_is_done_while_away_goes_out_once_after_the_greeting() {
    let mut p = phone();
    p.apply(Event::Do(reveal("round-1")));
    let s = p.apply(Event::Do(reveal("round-2")));
    assert!(s.held && s.send.is_empty());
    p.apply(Event::Opened);
    assert_eq!(p.apply(welcome()).send, [key()]);
    let s = p.apply(example("view-drawing"));
    assert_eq!((s.held, s.waiting, s.send), (false, true, vec![reveal("round-2")]));
    let s = p.apply(example("view-drawing"));
    assert!(!s.waiting && s.send.is_empty());
}

#[test]
fn a_refusal_keeps_its_reason_until_the_page_moves() {
    let mut p = phone();
    p.apply(welcome());
    p.apply(example("view-drawing"));
    let s = p.apply(example("refused"));
    assert!(s.at == At::Open && s.fault.is_some());
    assert!(p.apply(example("view-lobby-player")).fault.is_some(), "the view sent with the refusal");
    assert_eq!(p.apply(example("view-drawing")).fault, None);
}

#[test]
fn a_phone_that_is_not_let_in_says_so() {
    assert_eq!(phone().apply(example("refused")).at, At::Refused);
    assert_eq!(phone().apply(Event::RoomGone).at, At::NoRoom);
    assert_eq!(RoomClient::new(None, None).apply(Event::Opened).at, At::Refused);
    let s = phone().apply(Event::Heard(r#"{"type":"news"}"#.into()));
    assert_eq!((s.at, s.fault), (At::Joining, None));
}
