# A room with no internet

The coach's phone or tablet is the room. The players' phones talk to it over Bluetooth. Nothing goes to a server. The rules that stop anyone from peeking are in [core/nearby](../core/nearby) and section 20 of [the plan](../TEAM.PLAN.md). This page is only about how the bytes travel, so that iPhone and Android do the same.

**State: being built. Not tried on real phones yet, so we claim nothing about it.**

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
- After a new line, both sides start with an empty buffer.

[nearby-wire.json](../content/made-up/nearby-wire.json) holds samples. Both apps read the same file in their tests.

## What a phone shows

- Always: "Room with no internet. Your arrow stays on this phone until the round is closed."
- The arrows and the leave times. A verdict only when the round in the app is exactly the signed round.
- The core's own warnings, until the room ends.
- We never say that cheating is impossible.

## What somebody nearby could do

- The first message carries the seat code, and nothing encrypts it. A stranger's device in range could copy the room's id, pose as the coach and take that code.
- That does not let them read or change an arrow. The phone believes only what the key from the coach's screen has signed, and it stops when the coach's list holds another key for its seat: "The coach's device has another key for this phone. Start a new room."
- So a stranger can spoil the start of a room, but not in secret. The answer is a new room.
- Android waits 6 seconds from each new line for the core to accept the coach's signed list. It then drops a silent or unsigned device, skips it for 60 seconds and looks for another one. The same device can answer again after that.
- The coach first sends that list on "Everyone is in". A real coach who is still showing codes can time out too. Before joining closes, an Android coach holds a dropped phone's place for 75 seconds. The count includes these places. The coach still needs each phone's own key for the digits. If someone left for good, wait for their place to expire before closing joining.

## Android privacy

- The app asks for Bluetooth access when you start or join a room with no internet. Older Android phones ask for location to find the room.
- The scanner asks for the camera when you tap "Scan code". It reads frames in memory and saves none. You can paste the code instead.
- The coach keeps the room in memory. The player's private room file holds the invite and the saved round, including the drawing. It stays when the app closes. "Leave it" removes the file. If the file is damaged, the phone can remove it even if it cannot find the old key.
