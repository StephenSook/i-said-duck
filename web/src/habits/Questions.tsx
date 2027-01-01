import { Fragment } from 'react'
import type { Count, Habit } from '@duck/contracts'
import type { ReactNode } from 'react'
import { middle } from './cluster.ts'
import type { HabitData } from './join.ts'
import { nextSpot, smallSample } from './count.ts'
import { EARLY_MATCHES, EARLY_ROUNDS, LATER_ROUNDS } from './rule.ts'
import { KIND, many, near, nice, plain, rate, span, when } from './say.ts'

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

function afterRound(lost: Count | null, won: Count | null) {
  if (!lost || !won || !lost.from || !won.from || Math.min(lost.rounds, won.rounds) < LATER_ROUNDS) return null
  // With at least 10 rounds in each group, warn within two standard errors of a shared rate.
  // Rounds in one match can be alike, so this is only a rough guide.
  const p = (lost.hits + won.hits) / (lost.rounds + won.rounds)
  const error = Math.sqrt(p * (1 - p) * (1 / lost.rounds + 1 / won.rounds))
  const gap = Math.abs(lost.hits / lost.rounds - won.hits / won.rounds)
  return <>
    <span>After a lost round: {rate(lost)}, {when(lost)}.</span>
    <span>After a won round: {rate(won)}, {when(won)}.</span>
    {gap <= 2 * error && <span>A gap this small can be chance.</span>}
  </>
}

export function Elsewhere(props: Props & { later: boolean }) {
  const { habit, data, later } = props
  const full = data.depth?.checks?.[habit.id]?.full
  const after = data.depth?.checks?.[habit.id]?.after
  if (data.permissions?.dates === false || !habit.early.from) return null
  const parts = later ? ['early', 'later'] as const : ['early'] as const
  const answers = after && parts.map(part => afterRound(after.lost[part], after.won[part]))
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
    </details>}
    {answers && <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">Do they do it after a lost round too?</summary>
      <div className="hb-answer">
        {answers.some(Boolean) ? <>
          {answers.map((answer, i) => <Fragment key={parts[i]}>
            <b>{i === 0 ? 'First matches' : 'Later matches'}</b>
            {answer ?? <span>Too few rounds to say.</span>}
          </Fragment>)}
          <span>We leave out the first round of each half.</span>
        </> : 'Too few rounds to say.'}
      </div>
    </details>}
  </>
}

function OtherSpot({ habit, data, later }: Props & { later: boolean }) {
  const row = data.depth?.next?.[habit.id]
  if (!row && (data.permissions?.singleRounds === false || !habit.boxes.length)) return null
  function line(part: 'early' | 'later') {
    const count = habit[part]
    const spot = nextSpot(habit, data, part)
    if (spot === undefined) return <p>Too few rounds to say.</p>
    const boxes = part === 'later' && data.permissions?.singleRounds !== false
      ? habit.boxes.filter(b => b.part === 'later') : []
    return <div className="hb-answer">
      <b>{part === 'early' ? 'First matches' : 'Later matches. We looked afterwards.'}</b>
      <span>Here, {rate(count)}, {when(count)}.</span>
      {boxes.length === count.rounds && count.to && <span>Used anywhere on this map: {rate({ ...count, hits: boxes.filter(b => b.hit || b.stood).length })}, {span(count)}.</span>}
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
