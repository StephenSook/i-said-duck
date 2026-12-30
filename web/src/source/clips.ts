import type { Habit, RoundBox } from '@duck/contracts'
import type { HabitData } from '../habits/join.ts'
import { inWorld } from '../map/route.ts'
import { clipFields, requireValid as check } from './fields.ts'

export const clipStem = 'season/clips'
type Player = { agent: string; side: Habit['side']; track: [second: number, x: number, y: number][] }
type Row = Pick<RoundBox, 'date' | 'stood' | 'hit'> & { map: string; useAt?: number | null }
export type Clip = Row & { players: Player[] }
export type Clips<T = Clip> = { madeUp: boolean; clips: Record<string, Record<string, Record<number, T>>> }
export type ClipIndex = Clips<Row>

// Older files always start two seconds before the use. Null means before live play.
export const clipUseAt = ({ useAt = 2 }: Pick<Row, 'useAt'>) => useAt

export function clipFor<T extends Row>(file: Clips<T> | null | undefined, habit: Habit, box: RoundBox, madeUp = true) {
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

export function checkIndex(file: ClipIndex, data: HabitData, index?: ClipIndex) {
  check(file.madeUp === data.madeUp && Object.keys(file.clips).length)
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
