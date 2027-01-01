import type { Count, Habit, RoundBox, WeaponView } from '@duck/contracts'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { MapView } from '../map/MapView.tsx'
import { WatchClip } from './Clip.tsx'
import { ourTurret } from '../us.ts'
import { useMore } from './useMore.ts'
import { countOf, type Box, type Look, type Part } from './count.ts'
import type { HabitData } from './join.ts'
import { devicePairs, sameRounds } from './devices.ts'
import { LATER_ROUNDS } from './rule.ts'
import { question, turn } from './film.ts'
import { middle } from './cluster.ts'
import { watchFirst } from './coach.ts'
import { WINDOW, action, boxLine, day, eventsAndPatches, exampleLine, lastSeen, many, near, nice, gaps, mainKey, plain, rate, roundExamples, span, totalPeriod, when } from './say.ts'

const SHOWN = 6   // matches before "Show all"

function group(boxes: Box[]) {
  const out = new Map<string, Box[]>()
  for (const b of boxes) {
    const key = `${b.part} ${b.match}`
    const list = out.get(key)
    if (list) list.push(b)
    else out.set(key, [b])
  }
  return [...out]
}

export function MatchStrip({ boxes, pick }: { boxes: Box[]; pick: (name: string) => void }) {
  if (!boxes.length || boxes.some(b => !b.date)) return null
  const matches = group(boxes).map(([name, list]) => ({ name, part: list[0]!.part, count: countOf(list) }))
    .sort((a, b) => a.part.localeCompare(b.part) || a.count.from.localeCompare(b.count.from) ||
      a.name.localeCompare(b.name, 'en', { numeric: true }))
  const newest = matches.slice(-8)
  return <section aria-label="By match" className="hb-strip">
    {matches.length > 8 && <b>Newest 8 matches</b>}
    {(['early', 'later'] as const).map(part => {
      const rows = newest.filter(m => m.part === part)
      return rows.length > 0 && <div key={part}>
        <b>{part === 'early' ? 'First' : 'Later'}</b>
        {rows.map(({ name, count }) => {
          const fraction = count.hits + '/' + count.rounds
          const width = 100 * count.hits / count.rounds + '%'
          return <button type="button" key={name} aria-label={span(count) + ', ' + rate(count)} onClick={() => pick(name)}>
            <b>{fraction}</b>
            <span aria-hidden="true" className="block h-1 w-full bg-pale-sky"><span className="block h-full bg-deep-sky" style={{ width }} /></span>
            <span>{day(count.from, false)}</span>
          </button>
        })}
      </div>
    })}
  </section>
}

export function Also({ habit, box, data, later }: { habit: Habit; box: RoundBox; data: HabitData; later: boolean }) {
  const [query] = useSearchParams()
  const others = sameRounds(habit, data, later).filter(row => row.find(box)?.hit).map(row => row.other)
  if (!others.length) return null
  const link = (id: string) => {
    const params = new URLSearchParams({ habit: id })
    for (const key of ['own', 'keep']) for (const value of query.getAll(key)) params.append(key, value)
    return '/habits?' + params
  }
  return <div className="grid">
    <b>In this round they also did:</b>
    {others.map(h => <Link key={h.id} className="inline-flex min-h-12 items-center font-bold underline"
      to={link(h.id)} onClick={e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        document.querySelector<HTMLElement>('[data-seen]')?.focus({ preventScroll: true })
        scrollTo({ top: 0 })
      }}>{action(h, data)}</Link>)}
  </div>
}

export function Devices({ habit, boxes, data, look }: { habit: Habit; boxes: Box[]; data: HabitData; look: Look }) {
  const { search, hash } = useLocation()
  const fold = useRef<HTMLDetailsElement>(null)
  const pairs = devicePairs(habit, boxes, data, look)
  const id = (other: Habit, part: Part) => 'devices-' + part + '-' + encodeURIComponent(other.id)
  const linked = pairs.some(({ other, rows }) => rows.some(row => hash === '#' + id(other, row.part)))
  useLayoutEffect(() => {
    if (linked && fold.current) fold.current.open = true
  }, [linked, hash])
  if (!pairs.length) return null
  return <details className="hb-fold" ref={fold}>
    <summary>What else was there?</summary>
    {look.when && <p className="m-0">The time filter applies to both spots.</p>}
    {pairs.map(({ other, rows }) => {
      const place = near(middle(other.spot), other.map, data)
      return <div className="hb-answer" key={other.id}>
        <b>{nice(other.ability)}{place && ` near ${place}`}</b>
        {rows.map(({ part, both, without, shared }) => {
          const target = id(other, part)
          const open = hash === '#' + target
          const few = Math.min(without.rounds, both.rounds - without.rounds) < LATER_ROUNDS
          const showBoth = both.hits > 0
          const rounds = showBoth ? shared.filter(b => b.hit) : shared
          const label = (open ? 'Hide ' : 'See ') + many(rounds.length, 'round') + (showBoth ? ' with both spots' : ' we counted')
          return <div key={part}>
            <p className="m-0"><b>{part === 'early' ? 'First' : 'Later'} matches</b>. Both spots in the same round, {rate(both)}, {when(both)}.{' '}
              {nice(other.ability)} without the {plain(habit.ability)} here, {without.rounds ? `${rate(without)}, ${when(without)}.` : 'no rounds.'}
              {few && ' Too few rounds to compare.'}</p>
            <Link className="inline-flex min-h-12 items-center font-bold underline" aria-expanded={open}
              aria-label={`${label}, ${nice(other.ability)}, ${part} matches`}
              to={{ search, hash: open ? '' : '#' + target }}>{label}</Link>
            {open && <ul className="hb-list" id={target}>
              {rounds.map(b => <li key={JSON.stringify([b.match, b.roundNumber])}>{exampleLine(b, habit.map)}</li>)}
            </ul>}
          </div>
        })}
      </div>
    })}
  </details>
}

function RoundDetails({ line }: { line: ReturnType<typeof boxLine> | null }) {
  return <div aria-live="polite">{line && <div className="hb-open"><b>{line.title}</b>{line.more.map((m) => <span key={m}>{m}</span>)}</div>}</div>
}

export function RoundMap({ box, map, data }: { box: Box; map: string; data: HabitData }) {
  const world = data.worlds[map]
  const at = box.stood
  if (!at || !world) return <p className="m-0">No position to show for this round.</p>
  const place = near(at, map, data)
  return (
    <figure className="m-0 mt-2 max-w-sm">
      <MapView world={world} clear={[at]} label={place ? `${nice(map)}, near ${place}.` : nice(map)}>
        <circle cx={at.x} cy={at.y} r={world.size.w / 42} fill="var(--color-ink)" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </MapView>
      <figcaption className="mt-1 text-base">The dot marks where the player stood when using it, to the nearest metre.</figcaption>
    </figure>
  )
}

function Watch({ title, boxes, habit, data }: { title: string; boxes: Box[]; habit: Habit; data: HabitData }) {
  const { map } = habit
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div role="group" aria-label={title} className="grid content-start gap-2 wrap-anywhere">
      <b>{title}</b>
      {boxes.map((box, i) => (
        <div key={`${box.part} ${box.match} ${box.roundNumber}`}>
          <button type="button" className="toggle rounded-3xl py-3 wrap-anywhere text-left" aria-expanded={open === i}
            onClick={() => setOpen(open === i ? null : i)}
            onKeyDown={(e) => { if (e.key === 'Escape' && open === i) setOpen(null) }}>
            {exampleLine(box, map)}
          </button>
          <RoundDetails line={open === i ? boxLine(box, map, data) : null} />
          {open === i && <WatchClip habit={habit} box={box} data={data}>
            <RoundMap box={box} map={map} data={data} />
          </WatchClip>}
        </div>
      ))}
    </div>
  )
}

/** Only for a round where we saw it here. In a miss the time would belong to another spot, or to nothing. */
function setWhen(box: Box) {
  if (!box.hit) return ''
  if (box.window === 's0to20') return 'in the first 20 seconds'
  if (box.window === 's20to40') return '20 to 40 seconds in'
  if (box.window === 'after') return 'later than 40 seconds in'
  return ''
}

export function RoundExamples({ boxes, habit, later, data }: { boxes: Box[]; habit: Habit; later: boolean; data: HabitData }) {
  const { id, map } = habit
  const change = later && turn(habit)
  const practice = data.ready.includes(id) || (!data.permissions && id === ourTurret)
    ? <Link className="inline-flex min-h-12 items-center justify-self-start font-bold underline" to={`/table?habit=${encodeURIComponent(id)}`}>{later && habit.state === 'dead' ? 'Try an old round on the 3D table' : 'Try this habit on the 3D table'}</Link>
    : <p className="m-0 text-base">No 3D round for this habit.</p>
  const examples = roundExamples(boxes, true, data.permissions)
  const miss = roundExamples(boxes, false, data.permissions)[0]
  if (!examples.length && !miss && !change) return practice
  const picks = data.permissions && (!data.permissions.singleRounds || !data.permissions.dates || !data.permissions.opponents)
    ? [] : watchFirst(boxes, middle(habit.spot))
  const prompt = <p className="m-0 font-bold">{question(habit, data, later && habit.state === 'dead')}</p>

  return (
    <section aria-labelledby="hb-examples" className="grid gap-2">
      <h2 id="hb-examples" className="hb-title">See it yourself</h2>
      {change && <div>{change.map(line => <p className="m-0" key={line}>{line}</p>)}</div>}
      <div className="hb-watch">
        {examples.length > 0 && <Watch title="With it" boxes={examples} habit={habit} data={data} />}
        {miss && <Watch title={miss.there ? 'At another time' : 'Without it'} boxes={[miss]} habit={habit} data={data} />}
      </div>
      {picks.length ? <details className="hb-fold">
        <summary>Watch {picks.length > 1 && 'these '}{many(picks.length, 'round')} first, out of {boxes.length.toLocaleString('en-US')}</summary>
        <ol className="grid list-decimal gap-2 pl-6">
          {picks.map(({ box, why }) => {
            const timing = setWhen(box)
            return <li key={why}>
              <b>{why}</b> {exampleLine(box, map)}{timing && `, ${timing}`}
            </li>
          })}
        </ol>
        {prompt}
      </details> : (examples.length > 0 || miss) && prompt}
      {practice}
    </section>
  )
}

/** One box for each round. Press one to see which round it was. */
type RoundList = { boxes: Box[]; map: string; data: HabitData; misses: boolean }

type MatchList = Omit<RoundList, 'map'> & { habit: Habit; later: boolean }

export function Boxes({ boxes, target, ...props }: MatchList & { target?: string }) {
  const [open, setOpen] = useState('')
  const groups = group(boxes).filter(([, list]) => !props.misses || list.some(b => !b.hit))
  const limit = Math.max(SHOWN, groups.findIndex(([key]) => key === target) + 1)
  const { all, expand, close, list: root } = useMore(`[data-match]:nth-child(${limit + 1}) button`)
  const shown = all ? groups : groups.slice(0, limit)
  const [first, ...rest] = shown.map(([key, list]) => (
    <Match key={key} name={key} boxes={list} {...props} open={open} onOpen={setOpen} />
  ))
  if (!first) return <p className="m-0">No misses.</p>
  return (
    <div ref={root} onKeyDown={close}>
      {first}
      {!!rest.length && <details className="hb-fold hb-matches">
        <summary>More matches</summary>
        {rest}
        {groups.length > limit && !all && <button type="button" className="button mt-4" data-more="" onClick={expand}>Show all {many(groups.length, 'match', 'matches')}</button>}
      </details>}
    </div>
  )
}

function Match({ name, boxes, misses, data, habit, later, open, onOpen }: MatchList & { name: string; open: string; onOpen: (key: string) => void }) {
  const { map } = habit
  const list = misses ? boxes.filter(b => !b.hit) : boxes
  const row = useRef<HTMLDivElement>(null)
  const [stop, setStop] = useState(0)
  const first = list[0]!
  const picked = list.findIndex((_, i) => open === `${name} ${i}`)
  const line = picked >= 0 ? boxLine(list[picked]!, map, data) : null
  const count = countOf(boxes, first.part)
  const title = [first.opponent && `Against ${first.opponent}`, span(count), eventsAndPatches(boxes)].filter(Boolean).join(', ')
  // One tab stop for each match. The arrow keys walk along its boxes.
  const walk = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      onOpen('')
      return
    }
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -list.length, End: list.length }[e.key]
    if (!step) return
    e.preventDefault()
    const to = Math.min(list.length - 1, Math.max(0, stop + step))
    setStop(to)
    row.current?.querySelectorAll('button')[to]?.focus()
  }
  return (
    <div data-match={name}>
      <p className="m-0 mb-1"><b>{title || nice(map)}</b> <span className="whitespace-nowrap">{rate(count)}</span></p>
      <div ref={row} role="group" aria-label={`${title || nice(map)}, one button for each round`} className="hb-boxes" onKeyDown={walk}>
        {list.map((b, i) => (
          <button key={i} type="button" className="hb-box" data-hit={b.hit} tabIndex={i === stop ? 0 : -1} aria-expanded={picked === i}
            aria-label={`${b.roundNumber === null ? 'Round' : `Round ${b.roundNumber}`}, ${b.hit ? 'yes' : 'no'}`}
            onClick={() => { setStop(i); onOpen(picked === i ? '' : `${name} ${i}`) }}><span>{b.roundNumber}</span></button>
        ))}
      </div>
      <RoundDetails line={line} />
      {picked >= 0 && <Also habit={habit} box={list[picked]!} data={data} later={later} />}
    </div>
  )
}

const columns = ['Date', 'Round', 'Here', 'Against', 'Used near', 'When', 'Event', 'Patch', 'Starting weapon', 'Line-up']

export function RoundTable({ boxes, map, data, misses }: RoundList) {
  const visible = (name: string) => (name !== 'Date' || data.permissions?.dates !== false) &&
    (name !== 'Against' || data.permissions?.opponents !== false)
  const newest = boxes.filter(b => !misses || !b.hit).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') ||
    b.match.localeCompare(a.match, 'en', { numeric: true }) || (b.roundNumber ?? 0) - (a.roundNumber ?? 0))
  const summary = (['early', 'later'] as const).flatMap(part => {
    const count = countOf(boxes, part)
    if (!count.rounds) return []
    return [`${part === 'early' ? 'First' : 'Later'} matches: ${rate(count)}`, when(count), eventsAndPatches(boxes, part), count.from && lastSeen(boxes, part)]
  }).filter(Boolean).join('. ')
  return (
    <div className="hb-table" role="region" aria-label="Every round as a table" tabIndex={0}>
      <table>
        <caption>{summary && summary + '.'}</caption>
        <thead className="sr-only @min-[44rem]:not-sr-only"><tr>{columns.filter(visible).map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {newest.map((b, i) => (
            <tr key={i} data-part={b.part}>
              {[
                b.date && day(b.date),
                b.roundNumber, <b key="hit">{b.hit ? 'Yes' : 'No'}</b>, b.opponent,
                b.stood ? near(b.stood, map, data) : 'No position',
                b.window && nice(WINDOW[b.window]).replace(/^\w/, (c) => c.toUpperCase()),
                b.event, b.patch, b.weapon && nice(b.weapon), b.comp.map(nice).join(', '),
              ].map((value, j) => visible(columns[j]!) && <td key={columns[j]} className={columns[j] === 'Round' ? 'hb-number' : undefined}><span className="hb-column" aria-hidden="true">{columns[j]}</span>{value}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function WeaponTable({ view, data, cells, time }: {
  view: WeaponView; data: HabitData; cells: WeaponView['cells']; time: string
}) {
  const rest = gaps(view, data)
  const change = data.mainPlayer[mainKey(view)]?.change
  const rows: [string, string][] = [
    ['Held', `${rate(view.held)}, ${totalPeriod(view.held, view.map, data)}`], ['Kept from the round before', many(view.kept, 'round')], ['New that round', many(view.bought, 'round')],
    ...view.agents.map((a): [string, string] => [`Held by ${nice(a.agent)}`, many(a.rounds, 'round')]),
    ['Moved more than 5 metres', many(view.moved, 'round')], ['Moved toward the enemy start', many(view.forward, 'round')], ['Moved away from it', many(view.back, 'round')],
    ['Moved in seconds 0 to 20', many(view.early, 'round')], ['Moved in seconds 20 to 40', many(view.late, 'round')],
  ]
  if (rest) rows.push(
    ['Stayed close', many(rest.small, 'round')],
    ['We could not see all of it', many(rest.missing, 'round')],
  )
  const places = new Map<string, number>()
  for (const c of cells) { const n = near(c, view.map, data); places.set(n, Math.max(places.get(n) ?? 0, c.count)) }
  return <>
    {change !== undefined && data.permissions?.dates !== false && <details>
      <summary className="min-h-12 cursor-pointer py-3 font-bold">Did the main {view.weapon} holder change?</summary>
      {change?.from ? <div className="hb-answer">
        <b>{change.changed === null ? 'There was a tie later.' : change.changed
          ? 'The main holder changed.' : 'The main holder stayed the same.'}</b>
        <span>Later, a different player held it in {change.hits} of {many(change.rounds, 'round')}, {span(change)}.</span>
      </div> : <p>Too few rounds or a tie in the first matches.</p>}
    </details>}
    <div className="hb-table hb-two" role="region" aria-label="The same as a table" tabIndex={0}>
      <table>
        <caption>{view.team}, {view.weapon}, {nice(view.map)}, {view.side}.{time && ` Places from ${time}.`}</caption>
        <thead><tr><th scope="col">What</th><th scope="col">How often</th></tr></thead>
        <tbody>
          {rows.map(([a, b]) => <tr key={a}><td>{a}</td><td className={/^\d+ \w+$/.test(b) ? 'hb-number' : undefined}>{b}</td></tr>)}
          {[...places].sort((a, b) => b[1] - a[1]).map(([name, n]) => <tr key={name}><td>Stood near {name}</td><td className="hb-number">At least {many(n, 'round')}</td></tr>)}
        </tbody>
      </table>
    </div>
  </>
}
export function partName(c: Count, part: Part): string {
  const word = part === 'early' ? 'First' : 'Later'
  return c.series === 1 ? `${word} match` : c.series ? `${word} ${many(c.series, 'match', 'matches')}` : `${word} matches`
}
