#!/bin/bash
# Exercise the app's Keychain code under a fresh service, never the app's own.
set -euo pipefail
cd "$(dirname "$0")/.."
service="test.$(uuidgen)"
code=$(sed -n '/^private struct Locked {/,/^}/p' App/RoomLine.swift |
    sed "s/com\.stephensookra\.isaidduck\.room/$service/g")
[[ "$code" == *"kSecAttrService as String: \"$service\""* ]] || exit 1
{
  echo 'import Foundation
import Security'
  printf '%s\n' "$code"
  cat <<'SWIFT'
func check() throws {
    let live = ["last room", "damaged link", "damaged seat", "online coach",
                "waiting session https://example.org",
                "ws://localhost/api/rooms/aaaaaaaaaaaaaaaaaaaaaa/socket",
                "wss://example.org/api/rooms/bbbbbbbbbbbbbbbbbbbbbb/socket"]
    let keep = ["duck-room-made-up", "unrelated", "saved sessions https://example.org"]
    let sample = ["madeUp: true"]
    defer { for name in live + keep { _ = Locked(name: name).remove() } }
    for name in live + keep {
        let item = Locked(name: name)
        guard item.write(sample), try item.read() == sample else { throw CocoaError(.fileWriteUnknown) }
    }
    guard Locked.removeRooms(), live.allSatisfy({ !Locked(name: $0).exists }) else {
        print("Live seats remain.")
        exit(1)
    }
    for name in keep where try Locked(name: name).read() != sample {
        print("Lost a non-live account.")
        exit(1)
    }
    print("Live seats removed. Nearby key kept.")
}
try check()
SWIFT
} | swift -
