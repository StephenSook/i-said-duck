import { nice, patchNames } from '../ui/words.ts'
// Every sentence on the habit map. One place, so the tests can read them all.
import type { Count, Habit, HabitAnswer, RoundBox, WeaponView } from '@duck/contracts'
import { distance, middle } from './cluster.ts'
import { WINDOWS, countOf, nextSpot, smallSample, type Box, type Look, type Part, type Why } from './count.ts'
import { same, type HabitData, type Kind } from './join.ts'
import { EARLY_ROUNDS, ENOUGH, LATER_ROUNDS, MOVED } from './rule.ts'

export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`
export { nice }
export const plain = (name: string) => nice(name).toLowerCase()

export function watchTime(seconds: number) {
  if (seconds < 60) return 'under a minute'
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (!hours) return `${minutes} min`
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`
}

export const rate = (c: Count) => !c.from ? many(c.hits, 'round') : `${c.hits.toLocaleString('en-US')} of ${many(c.rounds, 'round')}`
export const day = (iso: string, year = true, month: 'short' | 'long' = 'short') => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month, day: 'numeric', timeZone: 'UTC', ...(year && { year: 'numeric' }) })

export function lastMatchLine(h: Habit, data: HabitData) {
  const match = data.lastMatch?.[h.id]
  if (!match || data.permissions?.dates === false) return ''
  const where = `${nice(h.agent)} in their last match on ${nice(h.map)}, ${day(match.date, true, 'long')}`
  return match.agentPlayed ? `They played ${where}.` : `They did not play ${where}, so this may not come up.`
}

// Both pages that print it put the count beside it.
// noinspection RateWithoutCount
export const percents = (h: Pick<Habit, 'range'>) => `${Math.round(h.range[0] * 100)}% to ${Math.round(h.range[1] * 100)}%`
export const span = (c: Pick<Count, 'from' | 'to'>) => (!c.from ? '' : c.from === c.to ? day(c.to) : `${day(c.from, c.from.slice(0, 4) !== c.to.slice(0, 4))} to ${day(c.to)}`)
export const when = (c: Count) => (!c.series ? 'no matches' : [span(c) || 'Dates unavailable', many(c.series, 'match', 'matches')].join(', '))

/** Include misses. They count towards the total even when the round time filter is on. */
export function eventsAndPatches(boxes: RoundBox[], part?: Part) {
  const rows = boxes.filter(b => !part || b.part === part).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
  const events = [...new Set(rows.map(b => b.event).filter(Boolean))]
  return [events.join(', '), patchNames(rows, true)].filter(Boolean).join('. ')
}

/** Totals have no round list. Label the map's dates separately from the counted matches. */
export function totalPeriod(count: Count & { event?: string; patch?: string }, map: string, data: HabitData, later = true) {
  if (count.event || count.patch) return [when(count), count.event, count.patch && `Patch ${count.patch}`].filter(Boolean).join('. ')
  const context = eventsOn(count, map, data, later)
  return context ? `${when(count)}. On this map: ${context}` : when(count)
}

function eventsOn(count: Count, map: string, data: HabitData, later: boolean) {
  const rows = data.habits.filter(h => h.map === map).flatMap(h => h.boxes.filter(b =>
    (later || b.part === 'early') && b.date && count.from && b.date >= count.from && b.date <= count.to))
  return eventsAndPatches(rows)
}

export const lastDate = (date?: string | null) => date ? `Last seen ${day(date)}` : 'Last date unknown'

export function lastSeen(boxes: RoundBox[], part: Part) {
  const hits = boxes.filter(b => b.part === part && b.hit)
  if (!hits.length) return part === 'later' ? 'Not seen in later matches' : 'Not seen in first matches'
  return lastDate(hits.some(b => !b.date) ? null : hits.map(b => b.date).sort().at(-1))
}

export function period(h: Pick<Habit, 'early' | 'later' | 'boxes'>, part?: Part) {
  const count = part ? h[part] : countOf(h.boxes)
  return [when(count), eventsAndPatches(h.boxes, part), part && h.boxes.length > 0 && count.from && count.rounds > 0 && lastSeen(h.boxes, part)].filter(Boolean).join('. ')
}

/** Three events or more are a wall of names on a phone. Then the count says how many, and the names wait behind a press. */
export function shortPeriod(h: Pick<Habit, 'early' | 'later' | 'boxes'>, part: Part) {
  const count = h[part]
  const boxes = h.boxes.filter(b => b.part === part)
  const events = new Set(boxes.map(b => b.event).filter(Boolean))
  if (events.size < 3) return ''
  const patches = new Set(boxes.map(b => b.patch).filter(Boolean))
  return `${when(count)}. ${many(events.size, 'event')}, ${many(patches.size, 'patch', 'patches')}. ${lastSeen(boxes, part)}`
}

export const WINDOW: Record<(typeof WINDOWS)[number], string> = {
  buy: 'before the round starts', s0to20: '0 to 20 seconds in', s20to40: '20 to 40 seconds in', after: '40 seconds or later',
}
/** Short enough for a filter on a phone. */
export const WINDOW_PICK: typeof WINDOW = { buy: 'Before the start', s0to20: '0 to 20 seconds', s20to40: '20 to 40 seconds', after: '40 seconds or later' }
export const KIND: Record<Kind | 'weapon', string> = {
  device: 'Devices', recon: 'Find enemies', smoke: 'Block the view', stall: 'Slow enemies down', flash: 'Blind enemies', weapon: 'Big weapons',
}

/** The nearest named place, as it reads inside a sentence: "near the corner". */
export function near(at: { x: number; y: number }, map: string, data: HabitData): string {
  const places = data.worlds[map]?.places ?? []
  return places.length ? places.reduce((a, b) => (distance(b.at, at) < distance(a.at, at) ? b : a)).name.replace(/^The /, 'the ') : ''
}
const place = (name: string, word: string) => (name ? ` ${word}near ${name}` : '')

export function sentence(h: Habit, data: HabitData): string {
  return `${h.team} ${action(h, data)}.`
}

export const verb = (h: Habit, data: HabitData) => data.abilities.find((a) => a.ability === h.ability)?.placed ? 'set' : 'used'
export function action(h: Habit, data: HabitData): string {
  return `${verb(h, data)} the ${plain(h.ability)}${place(near(middle(h.spot), h.map, data), 'from ')}`
}

export function holds(h: Pick<Habit, 'state' | 'early' | 'later' | 'roster'>): { word: string; more: string } {
  if (smallSample(h)) return {
    word: 'Too few rounds.',
    more: h.later.rounds ? 'There are too few rounds to check if it still holds.' : 'There are no later rounds to check.',
  }
  if (h.state === 'alive') return h.roster === 'changed'
    ? { word: 'It was still there.', more: 'But the team name or the five players changed. Look again before you plan on it.' }
    : { word: 'Still there.', more: 'They still do it often, and more than other teams.' }
  if (h.state === 'dead') return { word: 'Mostly gone.', more: 'The old number no longer holds.' }
  const less = h.later.hits * h.early.rounds < h.early.hits * h.later.rounds
  return { word: 'Not clear.', more: less ? 'Less often than before, but not gone.' : 'Other teams do it almost as often.' }
}

export function empty(seen: { why: Why; count: Count | null; habit?: Habit; boxes?: Box[] }, look: Pick<Look, 'team' | 'map' | 'side' | 'ability'>, data: HabitData): { say: string; more: string } {
  const { why, count, habit } = seen
  const thing = plain(look.ability)
  const where = `${nice(look.map)}, ${look.side}`
  const dated = count ? [when(count), seen.boxes && eventsAndPatches(seen.boxes, 'early')].filter(Boolean).join('. ') + '.' : ''
  // With extra filters we count one spot, not the whole ability, and the words say so.
  const here = habit && `${look.team}, ${thing}${place(near(middle(habit.spot), habit.map, data), '')}, with these filters`
  const agent = data.abilities.find((a) => a.ability === look.ability)?.agent
  if (why === 'never') return { say: !count?.from ? 'We never saw this.' : `We never saw this in ${many(count?.rounds ?? 0, 'round')}.`, more: here ? `${here}. ${dated}` : `${look.team} on ${where}, ${thing}. ${dated}` }
  const used = count ? `${look.team} used the ${thing} in ${rate(count)} on ${where}` : ''
  if (why === 'unsearched') return { say: 'No standing spot count is available.', more: `${used}. ${dated}` }
  if (why === 'spread' && data.abilities.some(a => a.ability === look.ability && a.kind !== 'device')) {
    const tries = data.depth?.standTries?.[look.side]
    return {
      say: 'No standing spot repeats often enough.',
      more: `${used}. ${dated}` + (tries ? ` We tried ${many(tries, 'case')} on ${look.side} across all teams.` : ''),
    }
  }
  if (why === 'few' && count && !here && count.rounds >= ENOUGH) return {
    say: 'Not enough to find one spot.',
    more: `${used}. We need at least ${EARLY_ROUNDS} rounds in the first matches, with some uses, and ${LATER_ROUNDS} in the later ones. ${dated}`,
  }
  if (why === 'few') return {
    say: count ? 'Too few rounds to say.' : 'We have no count for this weapon.',
    more: count && here ? `${here}: ${rate(count)}. ${dated}` : count ? `${used}. ${dated}` : `No ${look.ability} count for ${look.team} on ${where}.`,
  }
  if (why === 'none') return { say: 'We have no rounds like that.', more: `No count for ${look.team}${!habit && agent ? ` with ${nice(agent)}` : ''} on ${where}${habit ? ' that fit these filters' : ''}.` }
  if (why === 'unrecorded') return { say: 'We found no uses of this ability in the season.', more: `That does not mean ${look.team} never use it. We cannot see it.` }
  return { say: 'No spot passed the habit test.', more: count ? `${used}. ${dated}` : '' }
}

export function roundExamples<T extends RoundBox>(boxes: T[], hit = true, allow?: HabitData['permissions']) {
  const newest = boxes
    .filter((b) => b.hit === hit && (b.date || allow?.dates === false) && b.roundNumber !== null)
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.roundNumber! - a.roundNumber! || a.match.localeCompare(b.match))
  const matches = new Set<string>()
  const first: T[] = []
  const repeats: T[] = []
  for (const box of newest) {
    if (matches.has(box.match)) repeats.push(box)
    else {
      first.push(box)
      matches.add(box.match)
    }
  }
  return [...first, ...repeats].slice(0, 3)
}

export const exampleLine = (b: RoundBox, map: string) =>
  [b.date && day(b.date), b.opponent, nice(map), `Round ${b.roundNumber}`].filter(Boolean).join(', ')

export function watchLines({ boxes, map }: Habit) {
  const rounds = roundExamples(boxes.filter(b => b.opponent?.trim()))
  return rounds.length ? ['Watch:', ...rounds.map(b => exampleLine(b, map))] : []
}

/** A box opens to this. What the data does not say is not mentioned. */
export function boxLine(b: Box, map: string, data: HabitData | null): { title: string; more: string[] } {
  const title = [b.roundNumber !== null && `Round ${b.roundNumber}`, nice(map), b.opponent && `against ${b.opponent}`, b.date && day(b.date)].filter(Boolean).join(', ')
  const at = b.stood && data ? near(b.stood, map, data) : ''
  const time = b.window ? `, ${WINDOW[b.window]}` : ''
  const here = b.hit ? 'They did it here' : 'They did it here at another time'
  const did = b.there ? `${here}${time}.`
    : b.stood ? `They did it somewhere else${at && `, near ${at}`}${time}.` : 'No use recorded here.'
  const more = [
    did, [b.event, b.patch && `patch ${b.patch}`, b.weapon && `started with ${plain(b.weapon)}`].filter(Boolean).join(', '),
    b.comp.length ? `Line-up: ${b.comp.map(nice).join(', ')}` : '',
  ].filter(Boolean)
  return { title, more: more.map((line) => (line.endsWith('.') ? line : `${line}.`)) }
}

export const often = (quality: Habit['quality']) => (quality === '5hz' ? 'In the first matches, positions were read about five times a second.' : 'In some first rounds, positions were read about once a second.')

function video(h: Habit) {
  const { watched, confirmed } = h.byEye
  if (!watched) return 'No video was checked.'
  if (!h.early.from || !h.later.from) return `${many(watched, 'round')} checked on video. ${confirmed} agreed.`
  const rounds = many(h.early.rounds + h.later.rounds, 'round')
  const dates = h.boxes.length ? period(h) : span({ from: h.early.from, to: h.later.to })
  return `${watched.toLocaleString('en-US')} of ${rounds} watched by eye. ${confirmed.toLocaleString('en-US')} agreed with our count. ${dates}.`
}

export function sure(h: Habit, later = true): string[] {
  const early = period(h, 'early')
  return [
    ...h.early.from ? [`We estimated they did this in ${percents(h)} of rounds in the first matches. We counted ${rate(h.early)}, ${early}.`] : [],
    later && smallSample(h) ? h.thin ? 'It depends on one match, so there are too few rounds to say.' : 'Too few rounds to say.' : h.thin ? 'It depends on one match. Without it, we would not call this a habit.' : 'It still counts as a habit if we leave out the early match with the most hits.',
    often(h.quality),
    ...(later ? [
      video(h),
      { 'same-five': 'The same five played the most rounds in both parts, and played the last match we have.', changed: 'The team name or the five players changed, in these matches or after them.', unknown: 'We cannot compare the five who played the most rounds.' }[h.roster],
    ] : []),
  ]
}

export function answerLine(a: HabitAnswer, h: Habit, data: HabitData, later: boolean) {
  const at = near(a.from, h.map, data)
  const group = data.recounts?.answerGroups?.find(g => g.habitId === a.habitId && g.ability === a.ability &&
    g.agent === a.agent && g.window === a.window && same(g.count, a.count))
  const counted = group ? ` ${many(group.teams.length, 'team')} counted.` : ''
  return {
    what: `${nice(a.ability)}, ${nice(a.agent)}`,
    where: `One example${at && ` near ${at}`}${a.window ? `, ${WINDOW[a.window as NonNullable<RoundBox['window']>]}` : ''}.`,
    often: `All ${h.side === 'attack' ? 'defending' : 'attacking'} teams in rounds with this setup. ${rate(a.count)} with ${nice(a.agent)}.${counted} Used by ${many(a.teams, 'team')}.`,
    period: when(a.count),
    events: eventsOn(a.count, h.map, data, later),
    last: group?.last && lastDate(group.last),
    teams: group?.teams,
  }
}

export const mainKey = (w: WeaponView) => [w.team, w.map, w.side, w.weapon.toLowerCase()].join('/')
export function held(w: WeaponView, data: HabitData): string | null {
  const main = data.mainPlayer[mainKey(w)]
  if (!main) return null
  if (!w.held.from) return `The main player held it in ${many(main.mainPlayerRounds, 'round')}.`
  return `We counted one ${w.weapon} holder per round. One player held it in ${main.mainPlayerRounds} of ${many(w.held.hits, 'round')}. Others accounted for ${main.someoneElseRounds}.`
}
export const kept = (w: WeaponView) => `Kept from the round before in ${w.kept}. New that round in ${w.bought}.`

export function gaps(w: WeaponView, data: HabitData) {
  const missing = data.mainPlayer[mainKey(w)]?.missingMovement
  return missing === undefined ? null : { missing, small: w.held.hits - w.moved - missing }
}

export function moves(w: WeaponView, data?: HabitData): string {
  const rest = data && gaps(w, data)
  if (!w.held.from) return `Moved more than ${MOVED} metres in ${many(w.moved, 'round')}.`
  const seen = `Moved more than ${MOVED} metres in ${w.moved} of ${many(w.held.hits, 'round')}.`
  return rest ? `${seen} Stayed close in ${rest.small}.${rest.missing ? ` We could not see all of ${rest.missing}.` : ''}` : seen
}

export type Note = ReturnType<typeof oldNotes>[number]

/** The season lists a habit. We do not know what the team wrote down. */
export const oldNotes = (data: HabitData) => data.oldNotes.flatMap(({ keptBy, habitId }) => {
  const h = data.habits.find((x) => x.id === habitId)
  if (!h) return []
  const tail = smallSample(h) ? 'has too few rounds to say' : { dead: 'would be out of date', unclear: 'may be out of date', alive: 'would still hold' }[h.state]
  const counts = h.early.from && h.later.from
    ? `: ${rate(h.early)}, then ${h.later.hits.toLocaleString('en-US')} of ${h.later.rounds.toLocaleString('en-US')}` : ''
  return [{
    keptBy, habit: h, madeUp: data.madeUp,
    short: `An old note on ${h.team} ${tail}.`,
    counted: smallSample(h) ? '' : !counts ? `They ${action(h, data)}.`
      : `They ${action(h, data)} in ${rate(h.early)}, then in ${h.later.hits.toLocaleString('en-US')} of ${h.later.rounds.toLocaleString('en-US')}.`,
    say: `An old note on ${h.team} ${tail}${counts}.`,
    more: `${nice(h.ability)}, ${nice(h.map)}, ${h.side}. ${period(h, 'early')}. Then ${period(h, 'later')}. ${often(h.quality)}`,
  }]
})

/** The note a page may open on. A habit that somebody can still guess would give its answer away. */
export const firstNote = (data: HabitData) => oldNotes(data).find(n => !data.ready.includes(n.habit.id))

/** Where they went once a habit was gone. Only a spot that is busier than the old one, in a third of the rounds or more, is worth a look first. */
export function went(h: Habit, data: HabitData) {
  const spot = h.state === 'dead' && !smallSample(h) && h.later.from && h.later.rounds >= LATER_ROUNDS ? nextSpot(h, data, 'later') : null
  if (!spot || spot.hits <= h.later.hits || spot.hits * 3 < h.later.rounds) return ''
  const often = rate({ ...h.later, hits: spot.hits })
  return `Later they ${verb(h, data)} it more near ${near(spot.at, h.map, data)}, in ${often}. Check there first.`
}
