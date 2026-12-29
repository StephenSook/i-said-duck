import { parseClientMsg } from '@duck/contracts/parse'
import { practice } from './courtyard.ts'
import { packRoom, unpackRoom, type PackedRoom } from './pack.ts'
import { apply, checkWording, newRoom, SEATS, type Room } from './room.ts'
import { roundOf } from './setup.ts'

const prefix = '/saved?round#1.'
const limit = 8000
const expanded = 128 * 1024
export const tooLong = 'This round needs more than 8,000 characters, so the link was not copied.'

export function shareable(room: Room) {
  const { content, shown } = room
  return room.phase === 'finished' && !!room.card && !room.passing && !room.recordings &&
    room.seats.every(s => !s.joined && s.code === '') &&
    content.madeUp === true && content.world.madeUp === true && shown.length > 0 &&
    shown.every(s => s.scene.madeUp === true && content.scenes.some(r =>
      r.habitId === room.habitId && r.scene.id === s.scene.id && r.scene.madeUp === true))
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

// Do not send the room id, seat codes, guesses, drafts or a second copy of the last answers.
type Result = Pick<PackedRoom, 'version' | 'habitId' | 'shown' | 'card'> & { madeUp: true }

export async function roundLink(room: Room, origin: string) {
  if (!shareable(room)) throw Error('Private practice')
  const { version, habitId, shown, card } = packRoom(room)
  const result: Result = { madeUp: true, version, habitId, shown, card }
  const data = new Blob([JSON.stringify(result)])
  if (data.size > expanded) throw Error('This round is too large to share.')
  const compressed = data.stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer())
  if (bytes.length > limit) throw Error(tooLong)
  const link = origin + prefix + encode(bytes)
  if (link.length > limit) throw Error(tooLong)
  return link
}

async function decode(link: string): Promise<Result> {
  if (link.length > limit) throw Error(tooLong)
  const url = new URL(link)
  const data = link.slice(url.origin.length + prefix.length)
  if (!link.startsWith(url.origin + prefix) || !/^[\w-]+$/.test(data)) throw Error('Unknown link')
  const raw = atob(data.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0))
  if (encode(bytes) !== data) throw Error('Invalid encoding')
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > expanded) {
      await reader.cancel()
      throw Error('Round too large')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

export async function openRound(link: string) {
  const { madeUp, version, habitId, shown, card, ...extra } = await decode(link)
  if (madeUp !== true || Object.keys(extra).length || !Array.isArray(shown) || !shown.length ||
      shown.some(s => 'habit' in s) || !card) throw Error('Invalid result')
  const content = practice(habitId)
  const base = packRoom(newRoom(content, { id: 'shared', habitId, revealAfter: 0 }))
  const last = shown.at(-1)!
  const { id, kind, wording, goals, sealHash, salt, answers, reasons } = last
  const sealedAt = Date.parse(last.sealedAt)
  const now = { ...base.now, id, sceneId: last.scene.id, kind, wording, goals, sealHash, salt, sealedAt, revealFrom: sealedAt, answers, reasons }
  const room = unpackRoom({ ...base, version, habitId, shown, card, now, phase: 'finished' }, content)
  if (!shareable(room)) throw Error('Invalid card')

  // A saved room checks the last locks. A public link also has to check the earlier ones.
  for (const s of room.shown) {
    const drawing: Room = { ...room, phase: 'drawing', now: { ...now, id: s.id, sceneId: s.scene.id, wording: s.wording, answers: s.answers } }
    const expected = roundOf(drawing)
    const seats = new Set(s.answers.map(a => a.seat))
    if (checkWording(s.wording) || !s.goals.length || seats.size !== s.answers.length ||
      new Set(s.reasons.map(r => r.seat)).size !== s.reasons.length) throw Error('Invalid round')
    if (s.seats.length !== SEATS.length || s.seats.some((row, i) =>
      row.seat !== SEATS[i] || row.state !== (seats.has(row.seat) ? 'answered' : 'no-answer'))) throw Error('Invalid seats')
    if (JSON.stringify(s.scene) !== JSON.stringify(expected.scene) ||
      JSON.stringify(s.notes.spot) !== JSON.stringify(expected.notes.spot)) throw Error('Unknown scene')
    for (const { seat, reason } of s.reasons) {
      const msg = parseClientMsg({ type: 'reason', roundId: s.id, reason })
      if ('refused' in apply(drawing, seat, msg, { now: sealedAt })) throw Error('Invalid reason')
    }
    drawing.now.answers = []
    for (const { seat, roundId, ...draft } of s.answers) {
      const msg = parseClientMsg({ type: 'lock', roundId, draft })
      if ('refused' in apply(drawing, seat, msg, { now: sealedAt })) throw Error('Invalid arrow')
    }
  }
  return room
}
