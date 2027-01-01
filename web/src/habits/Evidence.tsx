import type { Count, Habit, HabitAnswer } from '@duck/contracts'
import type { Call, Common, Follow, HabitCheck, Score, Stand } from './depth.ts'
import { fits } from './count.ts'
import { distance, middle } from './cluster.ts'
import { cameTrue, confidence, groups } from './picks.ts'
import { useMore } from './useMore.ts'
import { METRES } from './rule.ts'
import type { HabitData } from './join.ts'
import { day, many, near, nice, plain, rate, span, when } from './say.ts'

type Props = { data: HabitData; habit: Habit }

const missing = (what: string) => <p className="m-0">This season does not list {what}.</p>

export function Chance({ data, habit }: Props) {
  const check = data.depth?.checks?.[habit.id]
  if (!check) return missing('the chance test for this habit')
  return <details>
    <summary className="min-h-12 cursor-pointer py-3 font-bold">{check.moreThanChance ? 'More than chance' : 'Could be chance'}</summary>
    <p>We counted each match once.{check.tries && check.teamTries
      ? ` On ${habit.side}, we checked ${many(check.teamTries, 'case')} for this team and ${check.tries} in all.`
      : ' We allowed for how many teams and devices we checked.'}</p>
    {data.permissions?.dates !== false && habit.others.from && check.wider !== undefined ? <div className="hb-answer">
      <b>Other teams at the same spot</b>
      <span>Within 3 metres, {rate(habit.others)}, {when(habit.others)}.</span>
      <span>Within 4 metres{check.sameEvent && ', at the same events'}, {check.wider
        ? `${rate(check.wider)}, ${when(check.wider)}` : 'no rounds to compare'}.</span>
    </div> : missing('a wider count for other teams')}
  </details>
}

const verdict: Record<string, string> = { alive: 'still there', dead: 'mostly gone', unclear: 'unclear' }

/** One short line beside the verdict. The counts behind it are under "How sure is this". */
export function SizeMatters({ data, habit }: Props) {
  const check = data.depth?.checks?.[habit.id]
  const sizes = check ? [check.small !== habit.state && 2, check.large !== habit.state && 4].filter(Boolean) : []
  return sizes.length ? <p>The answer changes at {sizes.join(' and ')} metres.</p> : null
}

export function SpotSize({ data, habit }: { data: HabitData; habit: Habit | Stand }) {
  const check: HabitCheck | undefined = 'id' in habit ? data.depth?.checks?.[habit.id] : habit
  if (!check) return missing('counts for other circle sizes')
  const other = [
    { size: 2, state: check.small, count: check.smallLater },
    { size: 4, state: check.large, count: check.largeLater },
  ].filter(c => c.state !== habit.state)
  // Without a verdict, the spot failed our test before any later match counted.
  const changes = other.filter(c => verdict[c.state])
  const failed = other.filter(c => !verdict[c.state]).map(c => c.size).join(' and ')
  const fails = failed && `At ${failed} metres it does not pass our habit test.`
  if (!changes.length) return fails ? <p className="m-0">{fails}</p> : null
  if (!changes.some(c => c.count)) {
    return <p>The answer changes at {changes.map(c => c.size).join(' and ')} metres{'id' in habit && ', but this season does not list the new count'}. {fails}</p>
  }
  const dates = span(habit.later)
  const describe = (size: number, state: string, count?: Count) => {
    const total = count ? rate(count) + (span(count) === dates ? '' : ', ' + span(count)) : 'count missing'
    return `${verdict[state] ?? state} at ${size} metres (${total})`
  }
  const alternatives = changes.map(c => describe(c.size, c.state, c.count)).join(' and ')
  return <p className="m-0">In later matches ({dates}), the habit was {describe(METRES, habit.state, habit.later)} but {alternatives}. {fails}</p>
}

function SharedSpot({ row, data }: { row: Common; data: HabitData }) {
  return <>
    <b>{row.team}, {plain(row.ability)} near {near(row.at, row.map, data)}</b>
    <span>{nice(row.map)}, {row.side}</span>
    <span>{row.team} used it in {rate(row.early)}, {when(row.early)}.</span>
    <span>Other teams used it in {rate(row.others)}, {when(row.others)}.</span>
  </>
}

export function RejectedSpot({ data, look }: { data: HabitData; look: Pick<Common, 'team' | 'map' | 'side' | 'ability'> }) {
  const row = data.depth?.common?.find(c => c.team === look.team && c.map === look.map &&
    c.side === look.side && c.ability === look.ability)
  return row && <div className="grid gap-1">
    <strong>Other teams used this spot too.</strong>
    <SharedSpot row={row} data={data} />
  </div>
}

export function CommonSetups({ data }: { data: HabitData }) {
  const rows = data.depth?.common
  if (!rows?.length) return missing('spots that teams shared')
  const top = [...rows].sort((a, b) => b.early.hits / b.early.rounds - a.early.hits / a.early.rounds).slice(0, 5)
  return <section className="mt-4 grid gap-3 wrap-anywhere" aria-labelledby="hb-common">
    <h2 className="hb-title" id="hb-common">They do this a lot. So does everyone.</h2>
    <p className="m-0">Do not plan around these. Each team used the spot less than twice as often as the others.</p>
    <ol className="hb-all">
      {top.map((row, i) => <li className="grid content-start rounded-xl bg-white px-4 py-3" key={i}>
        <SharedSpot row={row} data={data} />
      </li>)}
    </ol>
  </section>
}

export function Compare({ data, habit, answer }: Props & { answer: HabitAnswer }) {
  const pair = data.depth?.comparisons?.find(c => c.habitId === habit.id && c.ability === answer.ability &&
    c.agent === answer.agent && c.window === answer.window)
  if (!pair) return missing('this comparison')
  if (!pair.with || !pair.without || Math.min(pair.with.rounds, pair.without.rounds) < 10) {
    return <p className="m-0 font-bold">Too few rounds to compare.</p>
  }
  return <div className="mt-2 grid gap-2 text-base">
    <b>Same attacking teams against {habit.team} on {nice(habit.map)}</b>
    <div className="grid grid-cols-2 gap-3">
      {[pair.with, pair.without].map((c, i) => <div key={i} className="grid content-start">
        <b>{i ? 'Without it' : 'With it'}</b>
        <span>{rate(c)}</span>
        <span>{when(c)}</span>
      </div>)}
    </div>
  </div>
}

const age = { 2: '2 to 3', 4: '4 to 7', 8: '8 to 11', 12: '12 or more' }
const result = (r: Follow) => `${r.held} of ${r.watched} still held, ${day(r.from)}${r.from === r.to ? '' : ' to ' + day(r.to)}`

export function NoteAge({ data, habit }: Props) {
  const row = data.depth?.stale?.find(r => r.device === habit.ability)
  // A season that lists other devices had too few notes for this one. That needs no line.
  if (!row && data.depth?.stale?.some(r => r.device)) return null
  return row ? <p className="m-0">{nice(habit.ability)} notes after {age[row.weeks]} weeks. {result(row)}.</p>
    : missing('how long notes held up for this device')
}

// One or two cases, or one in ten, is no win for either of them.
function pickResult({ ours, plain, tried }: Score) {
  if (ours === plain) return 'They tied.'
  if (Math.abs(ours - plain) <= Math.max(2, tried / 10)) return 'About even. A gap this small can be chance.'
  return ours < plain ? 'The plain guess did better.' : 'Our pick did better.'
}

function PickScore({ score, title }: { score: Score; title?: string }) {
  if (!score.tried) return <p className="m-0">No picks to score.</p>
  return <div className="grid gap-1">
    {title && <span>{title}</span>}
    <b>{pickResult(score)}</b>
    <span>Our pick got {score.ours} of {score.tried}, {span(score)}.</span>
    <span>The plain guess got {score.plain} of {score.tried}, {span(score)}.</span>
  </div>
}

type Evidence = Pick<HabitData, 'madeUp' | 'depth' | 'habits' | 'worlds'>
const FIRST = 8

function TrackRecord({ calls, data }: { calls: Call[]; data: Evidence }) {
  const { all, expand, close, list } = useMore(`li:nth-child(${FIRST + 1})`)
  const ordered = calls.toSorted((a, b) => Number(cameTrue(a)) - Number(cameTrue(b)))
  return <div className="grid gap-4" ref={list} onKeyDown={close}>
    <div className="grid gap-3 lg:grid-cols-3">
      {groups(calls).map(({ label, n, won, early, later, rates }) =>
        <div key={label} className="grid content-start gap-1 rounded-xl bg-paper p-3">
          <b>When we were {label}</b>
          {rates ? <>
            <strong>{won} of {n} came true, {span(later)}.</strong>
            <span>Early on, {Math.round(100 * rates.average)}% on average per call, {rate(early)}, {span(early)}.</span>
            <span>Later we saw {Math.round(100 * rates.actual)}%, {rate(later)}, {span(later)}.</span>
          </> : <>
            <span>{many(n, 'call')}.{n > 0 && ` ${won} came true, ${span(later)}.`}</span>
            <span>Too few calls.</span>
          </>}
        </div>)}
    </div>
    <ol aria-label="First picks" className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
      {(all ? ordered : ordered.slice(0, FIRST)).map((c, i) => {
        // The map can split matches at a different point. A different spot is a different call.
        const habit = data.habits.find(h => fits(h, c) && distance(middle(h.spot), c.at) < 1)
        return <li key={i} tabIndex={i === FIRST ? -1 : undefined} className="grid content-start gap-1 border-t-4 border-paper pt-3">
          <strong>{c.team}, {nice(c.map)}, {c.side}</strong>
          <b>{nice(c.ability)} near {near(c.at, c.map, data)}</b>
          <span>We were {confidence(c)}. It {cameTrue(c) ? 'came true' : 'did not'}.</span>
          <span>Early on, {rate(c.early)}, {span(c.early)}.</span>
          <span>Later, {rate(c.later)}, {span(c.later)}.</span>
          {habit && <a className="inline-flex min-h-12 items-center justify-self-start font-bold underline"
            href={`/habits?habit=${encodeURIComponent(habit.id)}&later=1`}>See this habit on the map</a>}
        </li>
      })}
    </ol>
    {!all && calls.length > FIRST && <button type="button" className="toggle justify-self-start" data-more onClick={expand}>Show all {calls.length}</button>}
  </div>
}

export function SeasonEvidence({ data }: { data: Evidence }) {
  const { stale, dropped, shuffle, picks } = data.depth ?? {}
  const rows = stale?.filter(r => !r.device)
  const devices = stale?.filter(r => r.device)
  const reasons = Object.entries(dropped ?? {})
  const total = (counts: number[]) => counts.reduce((a, b) => a + b, 0)
  return <section className="card mt-12 grid gap-3 wrap-anywhere" aria-labelledby="season-test">
    <h2 id="season-test" className="m-0 text-2xl font-black">{data.madeUp ? 'Made-up season' : 'Season counts'}</h2>
    {picks && (!picks.tried || picks.from) ? <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">Did our first pick come true?</summary>
      {picks.calls?.length ? <TrackRecord calls={picks.calls} data={data} /> : picks.tried > 0 && missing('each pick')}
      <p>We picked one spot per team, map and side. The plain guess took the busiest spot for that device across all teams.</p>
      <p>Both picks used only early matches. A spot counted if the team used it in at least 4 in 10 later rounds.</p>
      {picks.season && <PickScore score={picks.season} title="Every team we counted" />}
      <PickScore score={picks} title={picks.season && 'Only the teams in this list'} />
      <p>Too few rounds in {many(picks.short, 'case')}.{picks.empty > 0 && ` No early spot in ${many(picks.empty, 'case')}.`}</p>
    </details> : missing('first picks')}
    {rows?.length ? <>
      <h3 className="m-0">How long notes held up</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {rows.map(r => <div key={r.weeks}><b>{age[r.weeks]} weeks</b><p className="m-0">{result(r)}.</p></div>)}
      </div>
    </> : missing('how long notes held up')}
    {devices?.length ? <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">By device</summary>
      <p>We checked the same spot from the end of the first matches. Each check needs ten rounds.</p>
      {devices.map(r => <p key={r.device + '/' + r.weeks}>
        {nice(r.device!)}, {age[r.weeks]} weeks. {result(r)}.
      </p>)}
    </details> : !!rows?.length && missing('results by device')}
    {shuffle ? <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">How many habits showed up by chance?</summary>
      <p>We found {shuffle.observed} before mixing up the teams. We picked the busiest spot again each time.</p>
      <p>Across {shuffle.round.length} searches each, we found {total(shuffle.round)} in all by mixing rounds and {total(shuffle.match)} by mixing whole matches.</p>
    </details> : missing('the chance test')}
    {reasons.length ? <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">Rows we left out</summary>
      <ul className="m-0 pl-5">{reasons.map(([reason, count]) => <li key={reason}>{count.toLocaleString('en-US')} {reason}</li>)}</ul>
    </details> : missing('the rows we left out')}
  </section>
}
