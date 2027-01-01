import type { Point } from '@duck/contracts'
import { distance } from './cluster.ts'
import { menu, type Box, type Note } from './count.ts'
import type { HabitData } from './join.ts'

const words = (text: string) => text.replace(/[\u2018\u2019]/g, "'").match(/[\p{L}\p{M}\p{N}]+(?:'t\b)?/giu) ?? []

const negative = new Set([
  'no', 'not', 'never', 'none', 'neither', 'nor', 'nothing', 'without', 'zero',
  'rarely', 'seldom', 'hardly', 'barely', 'gone', 'absent', 'removed',
  'stop', 'stops', 'stopped', 'stopping', 'quit', 'ceased', 'avoid', 'avoids', 'avoided', 'skip', 'skips', 'skipped',
  'cannot', 'dont', 'doesnt', 'didnt', 'isnt', 'cant', 'wont',
])

export function blockingWord(match: ReturnType<typeof matchNote>, mode: 'single' | 'sheet') {
  const { left, picks } = match
  if (mode === 'sheet') return left.find(word => !picks.place || !/^(at|near)$/i.test(word))
  // Only a single note has menus to show what we filled in.
  const i = left.findIndex(word => negative.has(word.toLowerCase()) || /n't$/i.test(word))
  if (i < 0) return
  if (left[i]!.toLowerCase() === 'no' && left[i + 1]?.toLowerCase() === 'longer') return left.slice(i, i + 2).join(' ')
  return left[i]
}

export function matchNote(text: string, data: HabitData, map: string) {
  const input = words(text)
  const lower = input.map(w => w.toLowerCase())
  const used = new Set<number>()
  function pick<T extends string>(choices: readonly T[]) {
    const hits = new Map<T, number[]>()
    for (const value of choices) {
      const phrase = words(value.toLowerCase())
      const article = phrase.length > 1 && phrase[0] === 'the'
      if (article) phrase.shift()
      if (!phrase.length) continue
      lower.forEach((_, i) => {
        if (phrase.every((word, j) => lower[i + j] === word && !used.has(i + j))) {
          const indices = phrase.map((_, j) => i + j)
          if (article && lower[i - 1] === 'the') indices.unshift(i - 1)
          const found = hits.get(value)
          if (found) found.push(...indices)
          else hits.set(value, indices)
        }
      })
    }
    for (const [value, indices] of hits)
      if ([...hits.values()].some(other => other.length > indices.length && indices.every(i => other.includes(i)))) hits.delete(value)
    if (hits.size !== 1) return
    const [value, indices] = [...hits][0]!
    indices.forEach(i => used.add(i))
    return value
  }
  const list = menu({ map, agent: '' }, data)
  const picks: Partial<Note> = {}
  const team = pick(list.team)
  const floor = pick(list.map)
  const side = pick(list.side)
  const ability = pick(menu({ map: floor ?? map, agent: '' }, data).ability.flatMap(g => g.list.map(a => a.ability)))
  const place = pick(data.worlds[floor ?? map]?.places.map(p => p.name) ?? [])
  if (team) picks.team = team
  if (floor) picks.map = floor
  if (side) picks.side = side
  if (ability) picks.ability = ability
  if (place) picks.place = place
  return { picks, left: input.filter((_, i) => !used.has(i)) }
}

/** A pasted line cannot borrow missing fields from the map or the previous line. */
export function sheetNote(text: string, data: HabitData): Note | null {
  const match = matchNote(text, data, '')
  const { team, map, side, ability, place = '' } = match.picks
  if (!team || !map || !side || !ability || blockingWord(match, 'sheet')) return null
  return { team, map, side, ability, place }
}

export function watchFirst(boxes: Box[], spot: Point) {
  const newest = boxes.filter(b => b.date && b.opponent && b.roundNumber !== null)
    .sort((a, b) => b.date!.localeCompare(a.date!) || b.roundNumber! - a.roundNumber!)
  const picks: { box: Box; why: string }[] = []
  function take(box: Box | undefined, why: string) {
    if (!box) return
    picks.push({ box, why })
    newest.splice(newest.indexOf(box), 1)
  }
  const hits = newest.filter(b => b.hit && b.stood)
  take(hits.sort((a, b) => distance(a.stood!, spot) - distance(b.stood!, spot))[0], 'Closest to the centre')
  const first = picks[0]?.box
  // The fairest pair is one match, with the habit and without it. Two teams can meet twice in a day.
  const pair = first && newest.find(b => !b.there && b.match === first.match && b.part === first.part)
  if (pair) take(pair, 'Miss, same match')
  else take(newest.find(b => !b.there), 'Miss')
  if (picks.length) take(newest.find(b => picks.every(p => p.box.opponent !== b.opponent)), 'Different opponent')
  take(newest[0], 'Newest left')
  return picks
}
