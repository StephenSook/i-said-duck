import type { Habit, RoundBox, Seat } from '@duck/contracts'
import type { HabitData } from '../habits/join.ts'
import { inWorld } from '../map/route.ts'
import { clipFields, requireValid as check } from './fields.ts'

export const clipStem = 'season/clips'
type Player = { agent: string; side: Habit['side']; track: [second: number, x: number, y: number][] }
type Row = Pick<RoundBox, 'date' | 'stood' | 'hit'> & { map: string; useAt?: number | null }
export type Clip = Row & { players: Player[] }
export type After = { map: string; end: number; players: { seat: Seat; track: Player['track'] }[] }
type Rows<T> = { madeUp: boolean; clips: Record<string, Record<string, Record<number, T>>> }
export type Clips = Rows<Clip> & { after?: Record<string, After> }
export type ClipIndex = Rows<Row> & { after?: string[] }

export function clipListing({ madeUp, clips, after }: Clips): ClipIndex {
  return {
    madeUp, clips: JSON.parse(JSON.stringify(clips, (key, value) => key === 'players' && Array.isArray(value) ? undefined : value)),
    ...(after && { after: Object.keys(after) }),
  }
}

// Older files always start two seconds before the use. Null means before live play.
export const clipUseAt = ({ useAt = 2 }: Pick<Row, 'useAt'>) => useAt

export function clipFor<T extends Row>(file: Rows<T> | null | undefined, habit: Habit, box: RoundBox, madeUp = true) {
  if (file?.madeUp !== madeUp || box.roundNumber === null) return
  const row = file.clips?.[habit.id]?.[box.match]?.[box.roundNumber]
  if (row && row.map === habit.map && row.hit === box.hit && row.date === box.date &&
    row.stood?.x === box.stood?.x && row.stood?.y === box.stood?.y) return row
}

function checkPlayers({ players }: Clip, habit: Habit, box: RoundBox, data: HabitData) {
  check(players.filter(p => p.track[0]![0] <= 2).length >= 6)
  for (const side of ['attack', 'defence'] as const) {
    const team = players.filter(p => p.side === side)
    check(team.length <= 5 && new Set(team.map(p => p.agent)).size === team.length)
    if (side === habit.side) check(team.every(p => box.comp.includes(p.agent)))
  }
  for (const { track } of players) check(track.every(([t, x, y], i) =>
    (!i || t > track[i - 1]![0]) && inWorld({ x, y }, data.worlds[habit.map]!)))
}

type Rounds = Pick<HabitData, 'practice' | 'worlds' | 'madeUp' | 'permissions'>

export function checkAfter(file: ClipIndex | Clips, data: Rounds, index?: ClipIndex | Clips) {
  const ids = Array.isArray(file.after) ? file.after : Object.keys(file.after ?? {})
  check(file.madeUp === data.madeUp && (Object.keys(file.clips).length || ids.length))
  check(new Set(ids).size === ids.length)
  // A recording is one round of one match. It needs every permission that the other single rounds need.
  const allow = data.permissions
  check(!ids.length || [allow?.dates, allow?.opponents, allow?.singleRounds, allow?.roundPairs].every(ok => ok !== false))
  for (const id of ids) {
    if (index) check(Array.isArray(index.after) ? index.after.includes(id) : Object.hasOwn(index.after ?? {}, id))
    const scene = data.practice.find(r => r.scene?.id === id)?.scene
    check(scene && scene.madeUp === data.madeUp && scene.side === 'attack')
    if (!file.after || Array.isArray(file.after)) continue
    const { map, players, end } = file.after[id]!
    check(map === scene.map && new Set(players.map(p => p.seat)).size === 5)
    for (const { seat, track } of players) {
      const dot = scene.players.find(p => p.ours && p.seat === seat)
      const [start, x, y] = track[0]!
      check(dot && start === 0 && Math.hypot(x - dot.x, y - dot.y) <= 2)
      check(track.every(([t, x, y], i) => t <= end && (!i || t > track[i - 1]![0]) && inWorld({ x, y }, data.worlds[map]!)))
    }
  }
}

export function checkIndex(file: ClipIndex | Clips, data: HabitData, index?: ClipIndex | Clips) {
  checkAfter(file, data, index)
  const habits = new Map(data.habits.map(h => [h.id, h]))
  for (const [id, matches] of Object.entries(file.clips)) {
    const habit = habits.get(id)
    check(habit && Object.keys(matches).length)
    const boxes = new Map(habit.boxes.map(box => [box.match + '/' + box.roundNumber, box]))
    const seen = new Set<boolean>()
    let clock: number | null | undefined
    for (const [match, rounds] of Object.entries(matches)) {
      check(Object.keys(rounds).length)
      for (const number of Object.keys(rounds)) {
        const box = boxes.get(match + '/' + number)
        check(box?.part === 'early' && !seen.has(box.hit))
        seen.add(box.hit)
        const clip = clipFor(file, habit, box, data.madeUp)
        check(clip && (clock === undefined || clock === clipUseAt(clip)))
        clock = clipUseAt(clip)
        if (index) {
          const listed = clipFor(index, habit, box, data.madeUp)
          check(listed && clipUseAt(listed) === clock)
        }
        if ('players' in clip) checkPlayers(clip as Clip, habit, box, data)
      }
    }
  }
}

export function checkedClips(value: unknown, data: HabitData, index?: ClipIndex): Clips {
  check(clipFields(value))
  const file = value as Clips
  checkIndex(file, data, index)
  if (index) checkIndex(index, data, file)
  return file
}
