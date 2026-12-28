# A room with no internet

The coach's phone or tablet is the room. The players' phones talk to it over Bluetooth. Nothing goes to a server. The rules that stop anyone from peeking are in [core/nearby](../core/nearby) and section 20 of [the plan](../TEAM.PLAN.md). This page is only about how the bytes travel, so that iPhone and Android do the same.

**State: a coach and five players finish a round in our tests, on an Android emulator and two iPhone simulators. Those tests carry the messages in memory. Bluetooth between real phones is not tried yet, so we claim nothing about it.**

## The code on the coach's screen

- One code for each seat, shown one at a time: `isaidduck-nearby:1:` and then the invite from the core, as base64url with no `=`.
- An app that reads another number than `1` says "This code is from another version of the app."

## The line

- The coach's device is the Bluetooth peripheral. Each player's phone is a central.
- **Service id:** SHA-256 of `duck-nearby-1:` and the room id. Take the first 16 bytes. Set the high half of byte 6 to `8`, and the two high bits of byte 8 to `10`. So a phone looks for its own room only, and a scan by others shows a random id.
- **Characteristic `to-coach`:** `6b1f0c52-3d0e-4c8b-9a57-2e8f4d61a0b1`, write with response.
- **Characteristic `to-player`:** `6b1f0c52-3d0e-4c8b-9a57-2e8f4d61a0b2`, notify.
- The coach's device sends no device name and nothing about the team, the map or the sentence.
- The line is up when the phone has turned on notifications. The coach's device then gives it a new number, never used before in this room. The phone says `connected` to the core.
- The line is gone when Bluetooth says so, when notifications stop, or after a message that breaks the rules below.
- After a drop the phone tries again after 1, 2, 4 and then every 8 seconds, until the player leaves. No limit, and one line on the screen that says so.

## One message

- 4 bytes with the length, highest byte first, and then the text in UTF-8.
- The longest message is 262,144 bytes. A longer one, a length of 0, or text that is not UTF-8 ends the line.
- The bytes go out in pieces that fit the connection. A piece can hold the end of one message and the start of the next. The other side only counts bytes.
- Nothing is sent before the last piece has left. Order is never changed.
- Each line holds at most 1,048,576 bytes of messages waiting to leave. Over that, or when one piece makes no progress for 10 seconds, that one line is dropped and comes back as after any drop. An iPhone or iPad coach cannot end one line. It drops that phone and takes the room off the air for a moment, and every phone looks for it again. That happens at most every 30 seconds, and never for a phone that has said nothing. So a hostile phone nearby can slow a room down, but it cannot read or change an arrow. Android 11 and older may not notice that. Then the player opens the room again.
- After a new line, both sides start with an empty buffer.

[nearby-wire.json](../content/made-up/nearby-wire.json) holds samples. Both apps read the same file in their tests.

## What a phone shows

- Always: "Room with no internet. Your arrow stays on this phone until the round is closed."
- The arrows and the leave times. A verdict only when the round in the app is exactly the signed round.
- The core's own warnings, until the room ends.
- "Round closed" and "Waiting for the others.", when the coach closed the round before this player locked.
- "One question, then it locks", before the arrow locks. The player picks the word and says "I chose this" or "I took it this way", taps "Lock without a reason", or goes "Back to my arrow". The lock and the reason go to the core in one step. If the last player locked first and was asked after, the round would close before they could answer.
- We never say that cheating is impossible.

## What the coach's screen shows

- "Show the six digits", on every page after the digits were checked, until the room ends.
- Which seats left while joining, or are waited for: "Waiting for seat 2."
- With no phone on the line, "Start the round" only says "No phone is connected. Wait for one to come back." The typed words stay.
- When a used seat code is tried again, one message, once: "If a player lost their place, start a new room." A new phone cannot take over a seat that is counted.

## What somebody nearby could do

- The first message carries the seat code, and nothing encrypts it. A stranger's device in range could copy the room's id, pose as the coach and take that code.
- That does not let them read or change an arrow. The phone believes only what the key from the coach's screen has signed, and it stops when the coach's list holds another key for its seat: "The coach's device has another key for this phone. Start a new room."
- So a stranger can spoil the start of a room, but not in secret. The answer is a new room.

## The six seconds

The coach's device first signs the seat list when the coach taps "Everyone is in".

- Without that list, the phone stays connected for as long as joining takes. After 6 seconds without a signed reply, it asks "Is your seat counted on the coach's screen? If not, look again." Tap "Look again" to skip that device for 10 seconds and search for another. If the coach is alone, the phone can find her again after 10 seconds.
- The question and button go away when a signed reply arrives, the line drops or the player leaves.
- With the signed list, even after a restart, the phone expects a fresh signed reply on each new line. After 6 seconds without one, it drops the device, skips it for 60 seconds and searches again.

## Privacy on iPhone and iPad

The camera scans a seat code. You can paste it instead. Only starting or joining this kind of room needs Bluetooth. The coach keeps the room in memory. Each player keeps a room file on the device, outside backups, with the invite, round and drawing. The coach reads the final line aloud.

"Leave room" and "Leave it" remove both the saved file and any unfinished copy. The app also removes the Keychain key if it can read the invite for that seat. If the phone loses its key, scanning the code starts a fresh join. If the coach already counted the old key, start a new room.

## Android privacy

- The app asks for Bluetooth access when you start or join a room with no internet. Older Android phones ask for location to find the room.
- The scanner asks for the camera when you tap "Scan code". It reads frames in memory and saves none. You can paste the code instead.
- The coach keeps the room in memory. The player's private room file holds the invite and the saved round, including the drawing. It stays when the app closes. "Leave it" removes the file. If the file is damaged, the phone can remove it even if it cannot find the old key.
