import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'

const app = '../../android/app/src/main/kotlin/com/stephensookra/isaidduck/'
const room = '../../android/room/src/main/kotlin/com/stephensookra/isaidduck/room/'
const kit = '../Packages/DuckKit/Sources/DuckKit/'
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const web = read('../../../web/src/local/room.ts')

for (const [phone, files] of Object.entries({
  iPhone: [kit + 'Room.swift', kit + 'SavedPlay.swift', kit + 'LiveSeat.swift', '../App/RoomLine.swift', '../App/Screens/LiveRoom.swift'],
  Android: [room + 'Room.kt', app + 'Game.kt', room + 'live/LiveSeat.kt', app + 'LiveRoom.kt', app + 'screens/LivePages.kt'],
})) {
  const source = files.map(read).join('\n')
  test(phone + ' uses the website word limit and fix', () => {
    for (const line of ['One word is longer than 140 characters.', 'Shorten it or split it into smaller words.']) {
      assert.ok(web.includes(line) && source.includes(line), line)
    }
  })
  test(phone + ' tells the player what was lost and how to get back', () => {
    for (const line of ['Could not save your changes.', 'Could not read your saved round.',
      'Could not restore your drawing.', 'Could not save your seat. You can type the seat code again.',
      'Could not restore your seat. You can type the seat code again.', 'Could not read the room.', 'Join again']) {
      assert.ok(source.includes(line), line)
    }
  })
}
