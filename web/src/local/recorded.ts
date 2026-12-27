import type { Draft, Shown } from '@duck/contracts'
import type { Content, SavedArrows } from '../content.ts'
import type { World } from '../map/route.ts'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { plansOf } from '../reveal/plans.ts'
import { stopsAt } from '../reveal/replay.ts'
import { firstWords } from '../ui/Sentence.tsx'
import { day, GOALS } from '../ui/words.ts'
import { kept } from './keep.ts'
import { apply, SEATS, type Room } from './room.ts'

type Run = Content['recorded'][number]

const date = (s: unknown) => typeof s === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const validDates = (run: { consent?: unknown; recordedOn?: unknown }) => date(run.consent) && date(run.recordedOn)

export type RunSource = NonNullable<Room['recordings']>[string]
export const runLabel = (source: RunSource) => `Recorded run, ${source.people} people, ${day(source.recordedOn)}.`

export function recordingsForScene(content: Content, sceneId: string) {
  return content.recorded.filter(r => r.sceneId === sceneId && r.people === SEATS.length
    && r.madeUp === content.madeUp && validDates(r))
}

export function recordingFor(room: Room) {
  if (room.passing || room.phase !== 'drawing' || room.now.answers.length) return
  return recordingsForScene(room.content, room.now.sceneId).find(r => r.wording === room.now.wording)
}

// Read the latest form only when the timer fires. This copy never enters browser history.
export async function preview(room: Room) {
  if (room.phase === 'writing' && !room.shown.length) {
    const form = kept<string | { text: string; picked: number[] }>(`duck-words-${room.id}-start`)
    const wording = typeof form === 'string' ? form : form?.text ?? firstWords(room.content.habits.find(h => h.id === room.habitId)!)
    const picked = typeof form === 'string' ? [0] : form?.picked ?? [0]
    const goals = picked.map(i => GOALS[i]!.goal)
    const step = apply(room, 'coach', { type: 'seal', roundId: room.now.id, wording, goals }, { now: Date.now() })
    if ('refused' in step) return
    room = step.room
  }
  const run = recordingFor(room)
  if (run) return recordedRoom(room, run)
}

export function afterLock(room: Room) {
  if (room.passing || room.phase !== 'drawing' || room.now.answers.length !== SEATS.length) return room
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: room.now.sealedAt })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}

// Load only after a lock, skip or idle timeout. The visitor never gets a seat in this room.
export async function recordedRoom(room: Room, run: Run) {
  if (recordingFor(room) !== run) throw Error('This recording does not match.')
  const data = 'answers' in run ? run : ((await import('../source/recorded-answers.json', { with: { type: 'json' } })).default as unknown as SavedArrows[])[run.index]
  if (!data?.madeUp || data.answers.length !== SEATS.length) throw Error('Missing answers.')
  const roundId = room.now.id
  let next = room
  for (const { seat, ...draft } of data.answers) {
    if (!SEATS.includes(seat)) throw Error('Unknown seat.')
    const locked = apply(next, seat, { type: 'lock', roundId, draft }, { now: room.now.sealedAt })
    if ('refused' in locked) throw Error(locked.refused.why)
    next = locked.room
  }
  if (next.now.answers.length !== SEATS.length) throw Error('Missing seat.')
  const { recordedOn, people, sawRoundBefore } = run
  return afterLock({
    ...next, now: { ...next.now, reasons: data.reasons },
    recordings: { ...room.recordings, [roundId]: { recordedOn, people, sawRoundBefore } },
  })
}

export const SKIPPED = 'You skipped this one.'

export function countLine(shown: Shown, mine: Draft | null, world: World) {
  if (!mine) return SKIPPED
  // A place name can cover several plans. Match a whole existing group without moving any seat.
  const end = mine.path.at(-1)!
  const match = plansOf(shown, world).find(plan => plan.seats.every(seat => {
    const other = shown.answers.find(a => a.seat === seat)!
    if (mine.hold || other.hold) return !!mine.hold && !!other.hold
    const point = other.path.at(-1)!
    return mine.endLevel === other.endLevel
      && Math.hypot(point.x - end.x, point.y - end.y) <= constants.samePlan.metres * constants.unitsPerMetre
      && Math.abs(stopsAt(other) - stopsAt(mine)) <= constants.samePlan.seconds
  }))
  const count = match?.seats.length ?? 0
  if (!count) return 'None of the five went this way.'
  return `${['', 'One', 'Two', 'Three', 'Four', 'Five'][count]} of the five went this way too.`
}

export function idlePlayback(target: EventTarget, play: (on: boolean) => void, still = false) {
  if (still) return () => {}
  const events = ['pointerdown', 'touchstart', 'touchmove', 'keydown', 'scroll', 'wheel']
  const start = () => setTimeout(() => play(true), 20_000)
  let timer = start()
  const reset = () => {
    clearTimeout(timer)
    play(false)
    timer = start()
  }
  for (const event of events) target.addEventListener(event, reset, { capture: true, passive: true })
  return () => {
    clearTimeout(timer)
    for (const event of events) target.removeEventListener(event, reset, true)
  }
}
