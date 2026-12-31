import { expect, test } from 'vitest'
import { sample } from '../sample.ts'
import { shipped } from '../habits/testing.ts'
import { checkedClips, type After } from './clips.ts'

const data = shipped()
const { scene } = sample.scenes[0]!
const players = scene.players.flatMap(({ seat, x, y }) => seat ? [{ seat, track: [[0, x, y], [2, x, y]] as [number, number, number][] }] : [])
const round: After = { map: scene.map, end: 2, players }
const file = { madeUp: true, clips: {}, after: { [scene.id]: round } }
const index = { madeUp: true, clips: {}, after: [scene.id] }

test('five starts, each within two metres, need only scene ids in the index', () => {
  const copy = structuredClone(file)
  copy.after[scene.id]!.players[0]!.track[0]![1] += 2
  expect(checkedClips(copy, data, index)).toEqual(copy)
  expect(() => checkedClips(copy, data, { ...index, after: [] })).toThrow()
  expect(() => checkedClips(copy, data, { ...index, after: [scene.id, 'extra'] })).toThrow()
  expect(() => checkedClips({ ...file, after: { unknown: round } }, data)).toThrow()
})

const faults: Record<string, (clip: After) => void> = {
  'another map': r => { r.map = 'rooftops' },
  'short lineup': r => { r.players.pop() },
  'duplicate seat': r => { r.players[1]!.seat = r.players[0]!.seat },
  'sixth seat': r => { Object.assign(r.players[0]!, { seat: 6 }) },
  'private field': r => { Object.assign(r.players[0]!, { player: 'hidden' }) },
  'empty track': r => { r.players[0]!.track = [] },
  'late start': r => { r.players[0]!.track[0]![0] = 1 },
  'wrong start': r => { r.players[0]!.track[0]![1] += 3 },
  'repeated time': r => { r.players[0]!.track[1]![0] = 0 },
  'reversed time': r => { r.players[0]!.track.push([1, 5, 5]) },
  'past the end': r => { r.end = 1 },
  'too long': r => { r.end = 21 },
  'off the map': r => { r.players[0]!.track[1]![1] = data.worlds[r.map]!.size.w + 1 },
  'fractional metre': r => { r.players[0]!.track[1]![2] = 2.5 },
}
test.each(Object.keys(faults))('rejects %s', fault => {
  const copy = structuredClone(file)
  faults[fault]!(copy.after[scene.id]!)
  expect(() => checkedClips(copy, data)).toThrow()
})
