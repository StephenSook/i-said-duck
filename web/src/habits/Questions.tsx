import type { Habit, Point } from '@duck/contracts'
import type { ReactNode } from 'react'
import { middle } from './cluster.ts'
import type { HabitData } from './join.ts'
import { smallSample } from './own.ts'
import { EARLY_MATCHES, EARLY_ROUNDS, LATER_ROUNDS, METRES } from './rule.ts'
import { KIND, many, near, nice, plain, rate, span, verb, when } from './say.ts'

type Props = { habit: Habit; data: HabitData }

export function OtherTeams({ habit, data, children }: Props & { children: ReactNode }) {
  const row = data.depth?.next?.[habit.id]
  if (!row || data.permissions?.dates === false || !habit.early.from || !habit.others.from) return <p>{children}</p>
  return <details>
    <summary className="min-h-12 cursor-pointer">{children}</summary>
    <div className="hb-answer">
      <b>{habit.team} in first matches</b>
      <span>{rate(habit.early)}, {when(habit.early)}.</span>
      {row.compared && habit.early.rounds >= EARLY_ROUNDS && habit.early.series >= EARLY_MATCHES
        ? <b>It is higher than in {row.lower} of {row.compared} other teams.</b>
        : <b>Too few rounds to compare.</b>}
      {row.excluded > 0 && <span>We left out {many(row.excluded, 'team')} with fewer than {LATER_ROUNDS} rounds.</span>}
    </div>
  </details>
}

// Older files have one rounded position per round. Count nearby metres once per distinct position.
function fromBoxes(habit: Habit, part: 'early' | 'later') {
  const cells = new Map<string, { at: Point; hits: number }>()
  for (const b of habit.boxes) {
    if (b.part !== part || b.hit || !b.stood) continue
    const key = JSON.stringify([b.stood.x, b.stood.y])
    const cell = cells.get(key)
    if (cell) cell.hits++
    else cells.set(key, { at: b.stood, hits: 1 })
  }
  let best = null
  for (const { at } of cells.values()) {
    let hits = 0
    for (let x = -METRES; x <= METRES; x++) for (let y = -METRES; y <= METRES; y++) {
      if (x * x + y * y <= METRES ** 2) hits += cells.get(JSON.stringify([at.x + x, at.y + y]))?.hits ?? 0
    }
    if (!best || hits > best.hits) best = { at, hits }
  }
  return best
}

export function Elsewhere(props: Props & { later: boolean }) {
  const { habit, data, later } = props
  const full = data.depth?.checks?.[habit.id]?.full
  const after = data.depth?.checks?.[habit.id]?.after
  if (data.permissions?.dates === false || !habit.early.from) return null
  return <>
    <OtherSpot {...props} />
    {full && <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">What if both teams had full gear?</summary>
      <p>Each team had at least 17,500 in gear.</p>
      <div className="hb-answer">
        {(['early', 'others', 'later'] as const).map(part => {
          if (part === 'later' && !later) return null
          const count = full[part]
          const label = { early: 'First matches', others: 'Other teams', later: 'Later with full gear' }[part]
          return <span key={part}>{label}, {count ? `${rate(count)}, ${when(count)}` : 'no rounds'}.</span>
        })}
      </div>
      {after && <details>
        <summary className="min-h-12 cursor-pointer py-3 font-bold">Do they do it after a lost round too?</summary>
        <div className="hb-answer">
          <b>First matches</b>
          {(['won', 'lost'] as const).map(result => {
            const count = after[result].early
            return <span key={result}>After a {result} round, {count && count.rounds >= LATER_ROUNDS
              ? `${rate(count)}, ${when(count)}` : 'Too few rounds to say'}.</span>
          })}
          {later && <>
            <b>Later matches</b>
            {(['won', 'lost'] as const).map(result => {
              const count = after[result].later
              return <span key={result}>After a {result} round, {count && count.rounds >= LATER_ROUNDS
                ? `${rate(count)}, ${when(count)}` : 'Too few rounds to say'}.</span>
            })}
          </>}
          <span>The first round of each half is left out.</span>
        </div>
      </details>}
    </details>}
  </>
}

/** Where they went once a habit was gone. Only a spot that is busier than the old one, in a third of the rounds or more, is worth a look first. */
export function went(h: Habit, data: HabitData) {
  const spot = h.state === 'dead' && !smallSample(h) && h.later.from && h.later.rounds >= LATER_ROUNDS ? nextSpot(h, data, 'later') : null
  if (!spot || spot.hits <= h.later.hits || spot.hits * 3 < h.later.rounds) return ''
  const often = rate({ ...h.later, hits: spot.hits })
  return `Later they ${verb(h, data)} it most near ${near(spot.at, h.map, data)}, in ${often}. Check there first.`
}

/** The busiest spot in the rounds without the ability here. */
export function nextSpot(habit: Habit, data: HabitData, part: 'early' | 'later') {
  const row = data.depth?.next?.[habit.id]
  return row ? row[part] : fromBoxes(habit, part)
}

function OtherSpot({ habit, data, later }: Props & { later: boolean }) {
  const row = data.depth?.next?.[habit.id]
  if (!row && (data.permissions?.singleRounds === false || !habit.boxes.length)) return null
  function line(part: 'early' | 'later') {
    const count = habit[part]
    if (part === 'early' ? count.rounds < EARLY_ROUNDS || count.series < EARLY_MATCHES : count.rounds < LATER_ROUNDS)
      return <p>Too few rounds to say.</p>
    const spot = nextSpot(habit, data, part)
    return <div className="hb-answer">
      <b>{part === 'early' ? 'First matches' : 'Later matches. We looked afterwards.'}</b>
      <span>Here, {rate(count)}, {when(count)}.</span>
      {spot ? <span>Near {near(spot.at, habit.map, data)}, {rate({ ...count, hits: spot.hits })}, {when(count)}.
        {spot.hits === 1 && ' Too few rounds to say they kept going there.'}</span>
        : <span>{data.permissions?.singleRounds === false ? 'We saw no other spot more than once in the rounds they missed here.'
          : 'We saw no other spot in the rounds they missed here.'}</span>}
    </div>
  }
  return <details>
    <summary className="min-h-12 cursor-pointer py-3 font-bold">If not here, then where?</summary>
    <p className="m-0">We picked the busiest spot in rounds without the {plain(habit.ability)} here.</p>
    {!row && <p className="m-0">We have at most one position per round, to the nearest metre.</p>}
    {line('early')}
    {later && habit.state === 'dead' && habit.later.from && line('later')}
  </details>
}

export function LikeThis({ habit, data }: Props) {
  const kind = (h: Habit) => data.abilities.find(a => a.ability === h.ability)?.kind
  const group = kind(habit)
  if (!group || data.permissions?.dates === false) return null
  const rows = data.habits.filter(h => h.map === habit.map && h.side === habit.side && kind(h) === group && !smallSample(h))
  if (rows.some(h => !h.later.from)) return null
  const alive = rows.filter(h => h.state === 'alive').length
  const dead = rows.filter(h => h.state === 'dead').length
  const dates = { ...habit.later, from: rows.map(h => h.later.from).sort()[0]!, to: rows.map(h => h.later.to).sort().at(-1)! }
  return <div className="hb-answer">
    <b>{nice(habit.map)}, {habit.side}. {KIND[group]} from every team in the season.</b>
    {rows.length < 3 ? <span>Too few habits to compare.</span> : <>
      <span>Of habits like this, {alive} of {rows.length} were still there later, {span(dates)}.</span>
      <div className="flex flex-wrap gap-1" aria-hidden="true">
        {rows.map(h => <b className="hb-square" key={h.id} data-outcome={h.state}>
          {{ alive: '+', dead: '-', unclear: '?' }[h.state]}
        </b>)}
      </div>
      <span>+ Still there ({alive}). - Gone ({dead}). ? Unclear ({rows.length - alive - dead}).</span>
    </>}
  </div>
}

export function Changes({ data }: { data: HabitData }) {
  if (data.permissions?.dates === false) return null
  const fresh = data.depth?.newSpots ?? []
  const gone = data.habits.filter(h => h.state === 'dead' && !smallSample(h))
  if (!fresh.length && !gone.length) return null
  return <details className="mb-4 wrap-anywhere">
    <summary className="min-h-12 cursor-pointer py-3 font-bold">What changed</summary>
    {!!fresh.length && <p>We looked afterwards to find new spots in the later matches.</p>}
    {[...fresh, ...gone].map(h => {
      const isNew = 'at' in h
      const at = isNew ? h.at : middle(h.spot)
      return h.early.from && h.later.from && <div className="hb-answer" key={JSON.stringify([h.team, h.map, h.side, h.ability, isNew])}>
        <b>{isNew ? 'New. Not tested yet.' : 'Mostly gone.'} {h.team}, {nice(h.map)}, {h.side}.</b>
        <span>{nice(h.ability)} near {near(at, h.map, data)}.</span>
        <span>First, {rate(h.early)}, {when(h.early)}.</span>
        <span>Later, {rate(h.later)}, {when(h.later)}.</span>
      </div>
    })}
  </details>
}
