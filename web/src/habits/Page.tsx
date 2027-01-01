import { approval } from '../content.ts'
import courtScenes from '../../../content/made-up/season/scenes.json'
import { ourTurret } from '../us.ts'
import { matchDates, ourChoices, ourLine, ourNow, smallSample, splitRounds } from './own.ts'
import type { Count, Habit, WeaponView } from '@duck/contracts'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { cardsForHabit, useCards } from '../coach/cards.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { middle } from './cluster.ts'
import { find, fits, isWeapon, menu, nearest, read, spots, strongest, write, type Look, type Part, type Seen } from './count.ts'
import type { HabitData } from './join.ts'
import { newestFive } from './devices.ts'
import { useMore } from './useMore.ts'
import { Choose, Filters } from './Filters.tsx'
import { HabitMap, type Estimate, type Mark } from './HabitMap.tsx'
import { Copy, Sheet, habitText, ourQuestion, ourText } from './Sheet.tsx'
import { Chance, CommonSetups, Compare, NoteAge, RejectedSpot, SizeMatters, SpotSize } from './Evidence.tsx'
import { OldNote } from './OldNote.tsx'
import { Changes, Elsewhere, LikeThis, OtherTeams } from './Questions.tsx'
import { Boxes, Devices, MatchStrip, RoundExamples, RoundTable, WeaponTable, partName } from './Rounds.tsx'
import { EARLY_ROUNDS } from './rule.ts'
import { WINDOW, WINDOW_PICK, answerLine, day, empty, eventsAndPatches, firstNote, held, holds, kept, lastDate, mainKey, many, moves, near, nice, oldNotes, percents, period, plain, rate, sentence, shortPeriod, span, sure, totalPeriod, watchTime, went, when } from './say.ts'

const NO_FIRST = 'No first rounds fit these filters.'
const noFirstRounds = (narrowed: boolean) => narrowed ? NO_FIRST : 'No first matches yet.'
const FEW = 8   // habits in the list before "Show all"

/** Our data does not hold every match, so this never says "their last match". */
function lastMatchLine(h: Habit, data: HabitData) {
  const match = data.lastMatch?.[h.id]
  if (!match || data.permissions?.dates === false) return ''
  const where = `${nice(h.agent)} in the last match we have on ${nice(h.map)}, ${day(match.date)}`
  return match.agentPlayed ? `They played ${where}.` : `They did not play ${where}, so this may not come up.`
}

function LastMatch({ habit, data }: { habit: Habit; data: HabitData }) {
  const line = lastMatchLine(habit, data)
  return line && <p className="hb-legend font-bold" role="status">{line}</p>
}

function NewestFive({ habit, data }: { habit: Habit; data: HabitData }) {
  const lineup = newestFive(habit, data)
  if (!lineup) return null
  return <p className="hb-five wrap-anywhere">
    {lineup.five && <>On {day(lineup.five.date)} they played <b>{lineup.five.agents.map(nice).join(', ')}</b>. </>}
    {lineup.missing && <>We do not have the five from {day(lineup.missing)}.</>}
  </p>
}

const noScore = { right: 0, answered: new Map<string, string>(), shown: new Set<string>() }
export const useScore = () => useState(noScore)

export function scoreGuess(score: typeof noScore, habit: Habit, guess: string) {
  if (habit.state === 'unclear' || score.answered.has(habit.id) || score.shown.has(habit.id)) return score
  return {
    ...score,
    right: score.right + Number(guess === (habit.state === 'alive' ? 'Still there' : 'Gone')),
    answered: new Map(score.answered).set(habit.id, guess),
  }
}

const times = { s0to20: '0 to 20 s', s20to40: '20 to 40 s', both: 'Both' }
function withPositions(seen: Seen, data: HabitData, choice: string | null) {
  if (seen.kind !== 'weapon') return seen
  const { view } = seen
  const windows = data.mainPlayer[mainKey(view)]?.windows
  const first = windows?.s0to20.length ? 's0to20' : 'both'
  const on = windows && (choice === 's0to20' || choice === 's20to40' || choice === 'both') ? choice : first
  const cells = windows && on !== 'both' ? windows[on] : view.cells
  const time = on === 'both' ? '' : WINDOW_PICK[on]
  return { ...seen, on, cells, time, minCell: windows?.minCell }
}

/** The habit page keeps the score, so a look at Us or Both does not lose it. */
export function Page({ data, kept }: { data: HabitData; kept?: ReturnType<typeof useScore> }) {
  const [query, setQuery] = useSearchParams()
  // Real matches open on what our own team should know first. No round of it is played, so its later matches give nothing away.
  const first = data.madeUp ? undefined : firstNote(data)
  const reader = (params: URLSearchParams) =>
    read(first && [...params.keys()].every(key => ['own', 'sheet', 'keep'].includes(key)) ? new URLSearchParams({ habit: first.habit.id, later: '1' }) : params, data)
  const look = reader(query)
  const seen = withPositions(find(look, data), data, query.get('positions'))
  const asked = query.get('habit')
  const lost = !!asked && !data.habits.some(h => h.id === asked)
  const [more, setMore] = useState(() => ['agent', 'patch', 'when', 'weapon', 'comp'].some((k) => query.get(k)))
  const own = useScore()
  const setScore = (kept ?? own)[1]
  const top = useRef<HTMLElement>(null)
  const showSheet = query.get('sheet') === '1'
  const trigger = useRef<HTMLButtonElement>(null)
  const returning = useRef(false)
  const sheet = (open: boolean) => {
    const params = new URLSearchParams(query)
    if (open) params.set('sheet', '1')
    else params.delete('sheet')
    setQuery(params, { replace: true })
  }
  useEffect(() => {
    if (!showSheet && returning.current) trigger.current?.focus()
    returning.current = showSheet
  }, [showSheet])
  const go = (next: Look, step = false) => {
    const params = write(next)
    if (query.get('landing') === '1' && fits(next, look) && next.later === look.later) params.set('landing', '1')
    if (query.has('own')) params.set('own', query.get('own')!)
    if (next.team === look.team && next.map === look.map) {
      for (const id of query.getAll('keep')) params.append('keep', id)
    }
    setQuery(params, { replace: !step })
  }
  /** Another view from further down the page: go there, and go up to it. */
  const visit = (next: Look) => { go(next, true); scrollTo({ top: 0 }); top.current?.focus({ preventScroll: true }) }
  const to = (v: Pick<Habit, 'team' | 'map' | 'side' | 'ability'>) => ({ ...look, team: v.team, map: v.map, side: v.side, ability: v.ability, agent: '', patch: '', when: '', weapon: '', comp: '', later: false, on: 'early', table: false }) as Look
  const now = 'habit' in seen ? seen.habit?.id ?? '' : ''
  // A guess counts only before its later matches were on the screen, here or on the opponent sheet.
  // The sheet names every faded habit, so a habit that it leaves out is given away too.
  const told = showSheet ? data.habits.filter(h => h.team === look.team && h.map === look.map).map(h => h.id).join()
    : look.later ? now : ''
  useEffect(() => {
    if (told) setScore(score => ({ ...score, shown: new Set([...score.shown, ...told.split(',')]) }))
  }, [told, setScore])
  const hasRounds = seen.kind === 'habit' || seen.kind === 'weapon'
  // A note tells both numbers, so a habit with a round to guess keeps its note shut. The card above already gives an open habit's numbers, unless a filter leaves rounds out.
  // A person picks which habits get a round, so many have none. Nobody should be left without a next step there. It says nothing about the later matches.
  const other = seen.kind === 'habit' && !data.ready.includes(now) && strongest(data.habits).find(h => data.ready.includes(h.id))
  const notes = oldNotes(data).filter(n => n.habit.id !== now ? !data.ready.includes(n.habit.id) : look.later && !(seen.kind === 'habit' && !seen.narrowed))

  return (
    <>
      <section ref={top} tabIndex={-1} aria-label="The habit" className="card" data-view={String(query)} data-seen={seen.kind === 'empty' ? seen.why : seen.kind}>
        <Filters look={look} data={data} reader={reader} open={more} onOpen={() => setMore(!more)} go={go} />
        <div className="hb-main">
          <div className="hb-words" aria-live="polite">
            {lost && <p className="m-0 font-bold">That link names a habit we do not have.{seen.kind !== 'empty' && ' Here is another one.'}</p>}
            {seen.kind === 'habit' && <HabitWords key={now} look={look} seen={seen} data={data} go={go} kept={kept ?? own} />}
            {seen.kind === 'stand' && <StandWords look={look} stand={seen.stand} data={data} go={go} />}
            {seen.kind === 'weapon' && <WeaponWords view={seen.view} data={data} />}
            {seen.kind === 'empty' && <EmptyWords look={look} seen={seen} data={data} go={visit} visit={(h) => visit(to(h))} />}
          </div>
          <Floor look={look} seen={seen} data={data} go={go} visit={(h) => visit(to(h))} />
          {seen.kind === 'habit' && <Facts look={look} seen={seen} data={data} />}
          {seen.kind === 'weapon' && <WeaponFacts view={seen.view} data={data} />}
        </div>
        <div className="hb-actions flex flex-wrap items-center gap-2">
          {look.later && seen.kind === 'habit' && <LastMatch habit={seen.habit} data={data} />}
          {other && <button type="button" className="button" onClick={() => visit(to(other))}>Practise another habit</button>}
          <button type="button" className={other ? 'button quiet' : 'button'} ref={trigger} onClick={() => sheet(true)}>Opponent sheet</button>
          {seen.kind === 'habit' && <Copy key={now} label={seen.narrowed ? 'Copy full habit' : 'Copy habit'} text={() => habitText(seen.habit, data, look.later)} />}
        </div>
      </section>

      {look.later && seen.kind === 'habit' && <NewestFive habit={seen.habit} data={data} />}
      <div className="hb-below">
        {hasRounds && (
          <div className="grid content-start gap-4">
            {seen.kind === 'weapon' ? <section aria-labelledby="hb-rounds" className="grid gap-4">
              <h2 id="hb-rounds" className="hb-title">The counts</h2>
              <p className="m-0">Only totals are available for this weapon.</p>
              <WeaponTable view={seen.view} data={data} cells={seen.cells} time={seen.time} />
            </section> : <EveryRound key={'rounds ' + now} look={look} seen={seen} data={data} go={go} />}
            {seen.kind === 'habit' && <Answers key={now} habit={seen.habit} later={look.later} data={data} />}
          </div>
        )}
        <div className={!hasRounds ? 'contents' : 'grid content-start gap-4'}>
          {notes.map((n) => (
            <section key={n.habit.id} className="grid content-start gap-2" aria-label={`For ${n.keptBy} about ${n.habit.team}`}>
              <p className="m-0"><b>For {n.keptBy}</b>{n.madeUp && <span className="tag ml-2">Made up</span>}</p>
              <p className="m-0 text-xl leading-snug font-black">{n.say}</p>
              <p className="m-0 text-base">{n.more}</p>
              {n.habit.id !== now && <button type="button" className="toggle justify-self-start" onClick={() => visit({ ...to(n.habit), later: true })}>Show it on the map</button>}
            </section>
          ))}
          {seen.kind === 'habit' && (
            <details className="hb-fold"><summary>How sure is this</summary>
              {seen.narrowed && <p className="m-0">This uses all first{look.later && ' and later'} matches.</p>}
              {look.later && <SpotSize data={data} habit={seen.habit} />}
              <Elsewhere habit={seen.habit} data={data} later={look.later} />
              {look.later && <LikeThis habit={seen.habit} data={data} />}
              <Chance habit={seen.habit} data={data} />
              <ul className="hb-list">{sure(seen.habit, look.later).map((line) => <li key={line}>{line}</li>)}</ul>
              {look.later && <NoteAge habit={seen.habit} data={data} />}
            </details>
          )}
          <section aria-labelledby="hb-old">
            <details className="hb-fold"><summary id="hb-old">Check an old note</summary>
              <OldNote look={look} data={data} onShow={(note) => visit({ ...to(note), later: true })} />
            </details>
          </section>
        </div>
      </div>
      <AllHabits data={data} now={seen.kind === 'stand' ? spotKey(seen.stand) : now} later={look.later} visit={(h) => visit(to(h))} />
      <CommonSetups data={data} />
      {showSheet && <Sheet look={look} data={data} close={() => sheet(false)} />}
    </>
  )
}

type Of<K extends Seen['kind']> = Extract<Seen, { kind: K }>
type Visit = (h: Pick<Habit, 'team' | 'map' | 'side' | 'ability'>) => void
const spotKey = (h: Habit | Of<'stand'>['stand']) => 'id' in h ? h.id : JSON.stringify([h.team, h.map, h.side, h.ability])

function useLanding(data: HabitData, look: Look, part: Part, allowed: boolean) {
  const [query, setQuery] = useSearchParams()
  if (!allowed || !data.landings) return {}
  const test = data.landings.tests.find(t => t.ability === look.ability && t.passed)
  const row = data.landings.looks.find(l => fits(l, look) && l.part === part)
  if (!test || test.ring === null || !row) return {}
  const radius = test.ring
  const open = query.get('landing') === '1'
  const toggle = () => {
    const next = new URLSearchParams(query)
    // The first note can open without any filters in the address.
    if (!query.has('habit')) for (const [key, value] of write(look)) next.set(key, value)
    if (open) next.delete('landing')
    else next.set('landing', '1')
    setQuery(next, { replace: true })
  }
  const estimates: Estimate[] | undefined = open ? row.places.map(({ at, count }) => ({
    ...at, radius, count: count.hits,
    name: `Near ${near(at, look.map, data)}, ${rate(count)}, ${span(count)}, our estimate.`,
  })) : undefined
  const button = <div className="hb-swap"><button type="button" aria-pressed={open} onClick={toggle}>Where it lands</button></div>
  // Every place has the same rounds under it, so the total and its dates are said once.
  const spots = row.places.map(({ at, count }, i) => `near ${near(at, look.map, data)} in ${i ? count.hits : rate(count)}`)
  const said = spots.length > 1 ? `${spots.slice(0, -1).join(', ')} and ${spots.at(-1)}` : spots[0]
  const note = open && <div className="hb-legend" role="status">
    <p className="m-0 font-bold">Throws probably came down {said}, {when(row.places[0]!.count)}.</p>
    <p className="m-0">Our estimate. The ring held {test.held} of {test.casts} newer throws that hurt somebody, {span(test)}.</p>
  </div>
  return { button, estimates, note }
}

function Floor({ look, seen, data, go, visit }: {
  look: Look; seen: ReturnType<typeof withPositions>; data: HabitData; go: (next: Look) => void; visit: Visit
}) {
  const [query, setQuery] = useSearchParams()
  const world = data.worlds[look.map] ?? Object.values(data.worlds)[0]!
  const known = look.map in data.worlds
  const landing = useLanding(data, look, seen.kind === 'stand' ? look.on : 'early',
    seen.kind === 'stand' || (seen.kind === 'empty' && !seen.habit && known))
  if (seen.kind === 'stand') return (
    <div className="hb-side">
      <HabitMap world={world} stand={seen.stand.at} estimates={landing.estimates} label={`Stands here to use it, near ${near(seen.stand.at, look.map, data)}.`} />
      <div className="hb-foot"><SourceTag from="drawn" />
        {look.later && data.landings?.looks.some(l => fits(l, look)) && <div className="hb-swap">
          {(['early', 'later'] as Part[]).map(p => <button type="button" key={p} aria-pressed={look.on === p} onClick={() => go({ ...look, on: p })}>{partName(seen.stand[p], p)}</button>)}
        </div>}
        {landing.button ?? <p className="hb-legend">This is where they stand. We do not know where it lands.</p>}
      </div>
      {landing.note}
    </div>
  )
  if (seen.kind === 'weapon') {
    const { view, on, cells, time, minCell } = seen
    const period = time ? `from ${time}` : 'in the first 40 seconds'
    const choose = (key: string) => {
      const next = new URLSearchParams(query)
      next.set('positions', key)
      setQuery(next, { replace: true })
    }
    return (
      <div className="hb-side">
        {minCell && <div className="hb-swap mb-2" role="group" aria-label="Holder positions">
          {Object.entries(times).map(([key, name]) => <button key={key} type="button" aria-pressed={on === key} onClick={() => choose(key)}>{name}</button>)}
        </div>}
        <HabitMap world={world} marks={cells} merge="max" label={`${view.team}, ${view.weapon} ${period}. ${rate(view.held)}, ${totalPeriod(view.held, view.map, data)}.`} />
        <div className="hb-foot"><SourceTag from="drawn" /><p className="hb-legend" aria-live="polite">
          {time && !cells.length ? `No spot had ${minCell} or more rounds ${period}.`
            : `Holder positions ${period}. 8+ means 8 or more rounds.`}
        </p></div>
      </div>
    )
  }
  if (seen.kind === 'empty') {
    const doors = known ? spots(data)
      .filter(h => h.team === look.team && h.map === look.map && !fits(h, look))
      .map(h => ({ id: spotKey(h), at: 'at' in h ? h.at : middle(h.spot), say: nice(h.ability), go: () => visit(h) })) : []
    return (
      <div className="hb-side">
        <HabitMap world={world} label={landing.estimates ? nice(look.ability) : `${known ? nice(look.map) : 'No map'}. Nothing is marked.`} doors={landing.estimates ? [] : doors} estimates={landing.estimates} />
        <div className="hb-foot"><SourceTag from="drawn" />{landing.button}
          {!landing.estimates && <p className="hb-legend">{doors.length ? 'What this team does do here. Press one.' : 'Nothing is marked on this map.'}</p>}
        </div>
        {landing.note}
      </div>
    )
  }
  return <HabitFloor look={look} seen={seen} data={data} go={go} />
}

function HabitFloor({ look, seen, data, go }: { look: Look; seen: Of<'habit'>; data: HabitData; go: (next: Look) => void }) {
  const world = data.worlds[look.map] ?? Object.values(data.worlds)[0]!
  const { habit, boxes } = seen
  const on = look.later && seen.later.rounds && (!seen.early.rounds || look.on === 'later') ? 'later' : 'early'
  const count = seen[on]
  const landing = useLanding(data, look, on, look.later && !seen.narrowed)
  const mine = boxes.filter((b) => b.part === on && b.stood && !b.there && (!look.when || b.window === look.when))
  const marks: Mark[] = mine.map((b) => ({ ...b.stood!, count: 1 }))
  // Without places in the rounds, the squares counted over all first rounds are the next best thing.
  const spot = middle(habit.spot)
  const loose = !boxes.some((b) => b.stood) && on === 'early' && !seen.narrowed ? habit.cells.filter((c) => Math.hypot(c.x - spot.x, c.y - spot.y) > 4) : []
  // A second spot can be old. Only the season's new spots had no early hits.
  const next = on === 'later' && !seen.narrowed && habit.state === 'dead' && !smallSample(habit) &&
    data.permissions?.dates !== false && habit.early.from && count.from
    ? data.depth?.newSpots?.find(s => fits(s, habit) && s.early.from && s.later.from) : undefined
  // It stands under the map, where there is room. Among the words it made the card jump when the later matches opened.
  const instead = look.later && !seen.narrowed && went(habit, data)
  return (
    <div className="hb-side">
      <HabitMap world={world} marks={[...marks, ...loose]} estimates={landing.estimates}
        ring={{ spot: habit.spot, word: nice(habit.ability), count: count.hits, next: next?.at }}
        label={`${nice(look.map)}, ${on === 'early' ? 'first' : 'later'} matches. ${count.rounds ? `${rate(count)}, ${shortPeriod(seen, on) || period(seen, on)}.` : NO_FIRST}`} />
      <div className="hb-foot"><SourceTag from="drawn" />{!seen.early.rounds ? <p className="hb-legend">{look.later ? partName(seen.later, 'later') : noFirstRounds(seen.narrowed)}</p> : look.later && seen.later.rounds > 0 ? (
        <div className="hb-swap" role="group" aria-label="What the map shows">
          {(['early', 'later'] as Part[]).map((p) => <button key={p} type="button" aria-pressed={on === p} onClick={() => go({ ...look, on: p })}>{partName(seen[p], p)}</button>)}
        </div>
      ) : <p className="hb-legend">Each number: rounds they used it there. Darker is more often.</p>}{landing.button}</div>
      {landing.note}
      {instead && <p className="mt-2 mb-0 font-bold">{instead}</p>}
    </div>
  )
}

const plainRate = (c: Count) => !c.from ? String(c.hits) : `${c.hits.toLocaleString('en-US')} of ${c.rounds.toLocaleString('en-US')}`
/** A big count. The size follows the longest of the numbers beside each other, so 1,284 of 1,284 still fits and both look the same. */
function Big({ count, beside = count, gone = false, link = false }: { count: Count; beside?: Count; gone?: boolean; link?: boolean }) {
  const text = plainRate(count)
  const word = count.rounds === 1 ? 'round' : 'rounds'
  return (
    <p className="hb-big" style={{ '--n': Math.max(text.length, plainRate(beside).length) } as CSSProperties}>
      {gone ? <><s className="hb-gone">{text}</s><span className="sr-only"> no longer holds</span></> : text}
      <small>{link ? <a href="#hb-rounds" aria-label={count.rounds === 1 ? 'See this round' : 'See these ' + many(count.rounds, 'round')}>{word}</a> : word}</small>
    </p>
  )
}

/** Opens the later matches. The button that did it is gone then, so the focus goes to what took its place. */
function useOpen<T extends HTMLElement>(look: Look, go: (next: Look, step?: boolean) => void) {
  const after = useRef<T>(null)
  const pressed = useRef(false)
  useEffect(() => { if (look.later && pressed.current) after.current?.focus(); pressed.current = false }, [look.later])
  return [after, () => { pressed.current = true; go({ ...look, later: true }, true) }] as const
}

function StandWords({ look, stand, data, go }: { look: Look; stand: Of<'stand'>['stand']; data: HabitData; go: (next: Look, step?: boolean) => void }) {
  const [after, open] = useOpen<HTMLDivElement>(look, go)
  const { early, later, others } = stand
  const tries = data.depth?.standTries?.[look.side]
  return (
    <>
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <SourceTag from="counted" madeUp={data.triedMadeUp} />
          <b>{stand.team}, {nice(stand.agent)} with {nice(stand.ability)}</b>
        </div>
        <h2 className="hb-who">Stands here to use it</h2>
        <p className="m-0">Within 3 metres of the footprints near {near(stand.at, stand.map, data)}.</p>
      </div>
      <div className="hb-counts">
        <div data-early={`${early.hits}/${early.rounds}`}>
          {look.later && <b>First</b>}
          <Big count={early} beside={look.later ? later : early} gone={look.later && stand.state === 'dead'} />
          <p>{when(early)}</p>
        </div>
        {look.later ? (
          <div ref={after} tabIndex={-1} data-later={`${later.hits}/${later.rounds}`}>
            <b>Later</b>
            <Big count={later} beside={early} />
            <p>{when(later)}</p>
          </div>
        ) : (
          <div><button type="button" className="button" onClick={open}>{later.series === 1 ? 'Open the later match' : 'Open the later matches'}</button></div>
        )}
      </div>
      <div className="hb-state">
        <p><b>Other teams</b> stood here to use it in {rate(others)}, {when(others)}.</p>
        {look.later && <>
          <p data-state={stand.state}>{stand.state === 'alive' ? 'Still there.' : stand.state === 'dead' ? 'Mostly gone.' : 'Not clear.'}</p>
          <SpotSize data={data} habit={stand} />
          {stand.earlier !== stand.state && <p>The answer changes if we start later matches one match earlier.</p>}
        </>}
        {tries && <details>
          <summary className="min-h-12 cursor-pointer py-3 font-bold">{stand.moreThanChance ? 'More than chance' : 'Could be chance'}</summary>
          <p>We counted each match once. We tried {many(tries, 'case')} on {look.side} across all teams.</p>
        </details>}
      </div>
    </>
  )
}

function PairCredit({ id, data }: { id: string; data: HabitData }) {
  const records = !data.permissions && id === ourTurret ? courtScenes : data.practice
  const record = records.find(s => s.habitId === id)
  return record && <p className="m-0 text-base">{approval(record)}</p>
}

function CloseCounts({ habit, data }: { habit: Habit; data: HabitData }) {
  const second = data.depth?.next?.[habit.id]?.early
  const { early, map } = habit
  if (!second || !early.from || !early.to || data.permissions?.dates === false || Math.abs(early.hits - second.hits) > 2) return null
  const first = near(middle(habit.spot), map, data)
  const other = near(second.at, map, data)
  if (!first || !other || first === other) return null
  return <p className="m-0 text-base">Almost even at {first} ({early.hits}) and {other} ({second.hits}) in {early.rounds} rounds, {span(early)}.</p>
}

function HabitWords({ look, seen, data, go, kept }: {
  look: Look; seen: Of<'habit'>; data: HabitData; go: (next: Look, step?: boolean) => void
  kept: ReturnType<typeof useScore>
}) {
  const { habit, early, later, narrowed } = seen
  const state = holds(habit)
  const earlyShort = shortPeriod(seen, 'early')
  const laterShort = look.later ? shortPeriod(seen, 'later') : ''
  const earlier = data.depth?.checks?.[habit.id]?.earlier ?? data.recounts?.earlier[habit.id]
  const changed = earlier && earlier !== habit.state
  const [after, open] = useOpen<HTMLDivElement>(look, go)
  const [score, setScore] = kept
  const firstGuess = score.answered.get(habit.id)
  const [unscored, setUnscored] = useState('')
  const [asking, setAsking] = useState(false)
  const ready = data.ready.includes(habit.id)
  const madeUp = data.habitMadeUp[habit.id]!
  const { cards } = useCards()
  const saved = cardsForHabit(cards, { habit: habit.id, madeUp }).length
  const savedLink = saved > 0 && <Link className="inline-flex min-h-12 items-center justify-self-start text-sm underline print:hidden" to="/coach#saved-cards">
    {many(saved, 'card')} saved in this browser
  </Link>
  const link = data.permissions?.singleRounds !== false
  const keeper = data.oldNotes.find(n => n.habitId === habit.id)?.keptBy
  // Before the later matches are open, this button must not give the answer away.
  const practise = ready && <Link className="button hb-go" to={`/?habit=${habit.id}`}>{look.later && habit.state === 'dead' ? 'Try an old round' : 'Practise this'}</Link>
  return (
    <>
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <SourceTag from="counted" madeUp={madeUp} />
          <b className="hb-small text-sm">{nice(habit.map)}, {habit.side}</b>
          {look.later && !narrowed && keeper && <b className="text-sm">For {keeper}</b>}
        </div>
        <h2 className="hb-who">{sentence(habit, data)}</h2>
        {!narrowed && <CloseCounts habit={habit} data={data} />}
      </div>
      <div className="hb-counts">
        <div data-early={`${early.hits}/${early.rounds}`}>
          {early.rounds ? <>
            {look.later && <b>First</b>}
            <Big count={early} link={link} beside={look.later ? later : early} gone={look.later && later.rounds > 0 && habit.state === 'dead' && !narrowed} />
            <p>{earlyShort || period(seen, 'early')}</p>
          </> : <p>{noFirstRounds(narrowed)}</p>}
        </div>
        {look.later ? (
          <div ref={after} tabIndex={-1} data-later={`${later.hits}/${later.rounds}`}>
            {!narrowed && firstGuess && <div className="text-base">Your first guess ({firstGuess}) counted.</div>}
            {!narrowed && unscored && <div className="text-base">Your guess: {unscored}</div>}
            {later.rounds ? <><b>Later</b><Big count={later} link={link} beside={early} /><p>{laterShort || period(seen, 'later')}</p></> : <p>{narrowed ? 'No later rounds fit these filters.' : 'No later matches yet.'}</p>}
          </div>
        ) : (
          <div className="grid content-start gap-2">
            <button type="button" className={ready ? 'toggle' : 'button'} onClick={open}>{later.series === 1 ? 'Open the later match' : 'Open the later matches'}</button>
            {practise || <p>Do they still do it?</p>}
          </div>
        )}
      </div>
      {!look.later && savedLink}
      <div className="flex flex-wrap justify-between gap-2">
        <WhichRounds habit={habit} data={data} later={look.later} counts={seen} />
        {(earlyShort || laterShort) && <details className="text-base">
          <summary className="min-h-12 cursor-pointer py-3 font-bold">Events and patches</summary>
          <p className="m-0">First matches: {period(seen, 'early')}</p>
          {look.later && later.rounds > 0 && <p className="mb-0">Later matches: {period(seen, 'later')}</p>}
        </details>}
        {!look.later && !narrowed && later.rounds > 0 && <details className="text-base" onToggle={e => setAsking(e.currentTarget.open)}>
          <summary className="min-h-12 cursor-pointer py-3 font-bold">Guess</summary>
          {asking && <div className="flex flex-wrap gap-2">
            {['Still there', 'Gone'].map(word => <button type="button" className="toggle" key={word}
              onClick={() => {
                if (habit.state === 'unclear' || (!firstGuess && score.shown.has(habit.id))) setUnscored(word)
                else setScore(current => scoreGuess(current, habit, word))
                open()
              }}>{word}</button>)}
          </div>}
        </details>}
      </div>
      <div className="hb-state">
        {look.later && later.rounds > 0 && (narrowed
          ? <p>Clear the extra filters to check the habit.</p>
          : <>
              <p data-state={habit.state}><b>{state.word}</b> {state.more}{firstGuess && <span className="ml-1 font-bold" role="status">You called {score.right} of {score.answered.size} right.</span>}</p>
              <SizeMatters data={data} habit={habit} />
              {changed && <p>{'The answer changes if "Later" starts one match earlier.'}</p>}
            </>)}
      </div>
      {look.later && practise}
      {look.later && savedLink}
      <PairCredit id={habit.id} data={data} />
      {look.later && data.estimated?.includes(habit.id) && <p className="m-0">Practice includes an estimated entry time.</p>}
    </>
  )
}

function Rates({ habit }: { habit: Habit }) {
  const counts = [habit.early, habit.others]
  if (counts.some(c => !c.rounds || !c.from || !c.to)) return null
  return <div className="hb-rates">
    {counts.map((c, i) => <p className="my-2" key={i}>
      <b>{i ? 'Other teams' : habit.team + ', all first matches'}</b> {rate(c)}, {when(c)}.
      <span aria-hidden="true" className="mt-1 block h-2 rounded-full bg-pale-sky">
        <span className="block h-full rounded-full bg-deep-sky" style={{ width: `calc(100% * ${c.hits} / ${c.rounds})` }} />
      </span>
    </p>)}
  </div>
}

function WhichRounds({ habit, data, later, counts = habit }: {
  habit: Habit; data: HabitData; later: boolean; counts?: Pick<Habit, Part>
}) {
  const info = data.recounts?.leftOut?.[habit.id]
  const agent = nice(habit.agent)
  const line = (part: Part) => {
    const omitted = info?.[part]
    const filtered = habit[part].rounds - counts[part].rounds
    const reasons = [
      omitted && `${omitted.noAgent} without ${agent}`,
      omitted && info?.lateSecond && `${omitted.tooShort} ended too soon`,
      filtered > 0 && `${filtered} left out by filters`,
    ].filter(Boolean)
    return reasons.length > 0 && <p className="m-0">{part === 'early' ? 'First' : 'Later'} matches: {reasons.join(', ')}.</p>
  }
  return (
    <details className="text-base">
      <summary className="min-h-12 cursor-pointer py-3 font-bold">
        {nice(habit.side)} rounds with {agent}{info?.lateSecond ? ` lasting at least ${info.lateSecond} seconds` : ''}
      </summary>
      {line('early')}
      {later && line('later')}
      <p className="m-0">A round counts even if they never used the ability.</p>
      {!info && <p className="m-0">For late setups we skip rounds that ended too soon. Left-out totals unavailable.</p>}
      {data.permissions?.dates !== false && <Rates habit={habit} />}
    </details>
  )
}

/** What stands beside the count: other teams and what makes the count weak. */
function Facts({ look, seen: { habit, early, narrowed }, data }: { look: Look; seen: Of<'habit'>; data: HabitData }) {
  const last = data.recounts?.leftOut?.[habit.id]?.otherLast
  // The habit's own event and patches stand beside its count. Say them again only if they differ.
  const total = totalPeriod(habit.others, habit.map, data, look.later)
  const dated = total.endsWith(`On this map: ${eventsAndPatches(habit.boxes, look.later ? undefined : 'early')}`) ? when(habit.others) : total
  const only = [look.patch && `patch ${look.patch}`, look.when && (WINDOW[look.when as keyof typeof WINDOW] ?? look.when), look.weapon && `starting weapon ${plain(look.weapon)}`, look.comp && `line-up ${look.comp.split(',').map(nice).join(', ')}`].filter(Boolean)
  return (
    <div className="hb-facts">
      <SourceTag from="counted" madeUp={data.habitMadeUp[habit.id]!} />
      <OtherTeams habit={habit} data={data}>
        <b>Other teams{narrowed && ', all rounds'}:</b> {rate(habit.others)}, {dated}. With {nice(habit.agent)}.{habit.others.hits > 0 && last && ` ${lastDate(last)}.`}
      </OtherTeams>
      {narrowed && <p><b>Only {only.join(', ')}.</b> In all first rounds: {rate(habit.early)}, {period(habit, 'early')}.</p>}
      {(habit.thin || habit.quality === '1hz' || (narrowed && early.rounds < EARLY_ROUNDS)) && (
        <p className="flex flex-wrap gap-2">
          {narrowed && early.rounds < EARLY_ROUNDS && <span className="tag">Few rounds with these filters</span>}
          {habit.thin && <span className="tag">Depends on one match</span>}
          {habit.quality === '1hz' && <span className="tag">Some early positions read once a second</span>}
        </p>
      )}
    </div>
  )
}

function WeaponWords({ view, data }: { view: WeaponView; data: HabitData }) {
  return (
    <>
      <div className="grid gap-1">
        <SourceTag from="counted" madeUp={data.weaponsMadeUp} />
        <h2 className="hb-who">{view.team} held the {view.weapon} in {view.side} on {nice(view.map)}.</h2>
      </div>
      <div><Big count={view.held} /><p className="m-0 text-base">{totalPeriod(view.held, view.map, data)}</p></div>
    </>
  )
}

function WeaponFacts({ view, data }: { view: WeaponView; data: HabitData }) {
  const main = held(view, data)
  return (
    <div className="hb-facts">
      <SourceTag from="counted" madeUp={data.weaponsMadeUp} />
      <ul className="hb-list">
        {main && <li>{main}</li>}
        <li>Played as {view.agents.map((a) => `${nice(a.agent)} in ${a.rounds}`).join(', ')}.</li>
        <li>{kept(view)}</li>
        <li>{moves(view, data)}</li>
      </ul>
    </div>
  )
}

function EmptyWords({ look, seen, data, go, visit }: { look: Look; seen: Of<'empty'>; data: HabitData; go: (next: Look) => void; visit: Visit }) {
  const noFirst = seen.habit && !look.later && seen.why === 'none'
  const { say, more } = empty(seen, look, data)
  const extra = !!(look.patch || look.when || look.weapon || look.comp) && !isWeapon(look.ability)
  const next = nearest(look, data)
  const names = { agent: 'agent', patch: 'patch', when: 'round time', weapon: 'starting weapon', comp: 'line-up' }
  const clear = next?.clear.map(k => names[k]).join(', ')
  const other = !next && strongest(data.habits).find(h => h.early.hits)
  const stand = data.depth?.stands?.find(s => s.team === look.team) ?? data.depth?.stands?.[0]
  return (
    <>
      <div className="grid gap-1">
        {/* What the data does not record was not counted, so it gets no tag. */}
        {seen.why !== 'unrecorded' && <SourceTag from="counted" madeUp={seen.habit ? data.habitMadeUp[seen.habit.id]! : data.triedMadeUp} />}
        <h2 className="hb-who" data-empty={seen.why}>{!noFirst ? say : extra ? NO_FIRST : `No first matches for ${look.team} yet.`}</h2>
      </div>
      {!noFirst && <p className="m-0">{more}</p>}
      {seen.why === 'spread' && <RejectedSpot data={data} look={look} />}
      {seen.habit && seen.count && <WhichRounds habit={seen.habit} data={data} later={false} counts={{ early: seen.count, later: seen.habit.later }} />}
      {seen.habit && !look.later && <button type="button" className="toggle justify-self-start" onClick={() => go({ ...look, later: true })}>Open the later matches</button>}
      {next && <button type="button" className="button justify-self-start" onClick={() => go(next.look)}>
        {next.changes.length ? 'Switch to ' + next.changes.map(nice).join(', ') + (clear ? ' and clear ' + clear : '') : 'Clear ' + clear}
      </button>}
      {other && <button type="button" className="button justify-self-start" onClick={() => visit(other)}>Show the strongest habit</button>}
      {stand && (!next || !fits(stand, next.look)) &&
        <button type="button" className="button quiet justify-self-start" onClick={() => visit(stand)}>Show a standing spot</button>}
    </>
  )
}

function EveryRound({ look, seen, data, go }: { look: Look; seen: Of<'habit'>; data: HabitData; go: (next: Look, step?: boolean) => void }) {
  const { habit, boxes, early, later } = seen
  const visible = look.later ? boxes : boxes.filter(b => b.part === 'early')
  const [onlyMisses, setOnlyMisses] = useState(false)
  const [target, setTarget] = useState<{ name: string } | null>(null)
  const section = useRef<HTMLElement>(null)
  const pick = (name: string) => {
    setOnlyMisses(false)
    setTarget({ name })
    if (look.table) go({ ...look, table: false })
  }
  useLayoutEffect(() => {
    if (!target || look.table) return
    const match = section.current?.querySelector<HTMLElement>(`[data-match="${CSS.escape(target.name)}"]`)
    const fold = match?.closest('details')
    if (fold) fold.open = true
    match?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus()
    match?.scrollIntoView({ block: 'center' })
  }, [target, look.table])
  const hasMisses = visible.some(b => !b.hit)
  const misses = hasMisses && onlyMisses
  const controls = <div className="flex flex-wrap items-center justify-between gap-3">
    <h2 id="hb-rounds" tabIndex={-1} className="hb-title">{look.table && data.permissions?.dates !== false ? 'Every round, newest first' : 'Every round'}</h2>
    <button type="button" className="toggle" aria-pressed={look.table} onClick={() => { setTarget(null); go({ ...look, table: !look.table }) }}>{look.table ? 'Show as boxes' : 'Show as a table'}</button>
    {hasMisses && <button type="button" className="toggle" aria-pressed={misses} onClick={() => setOnlyMisses(!misses)}>Only the misses</button>}
  </div>
  const [after, open] = useOpen<HTMLHeadingElement>(look, go)
  const watch = !seen.narrowed && data.depth?.checks?.[habit.id]?.watch
  const rounds = habit.early.rounds + (look.later ? habit.later.rounds : 0)
  const long = watch && <p className="m-0">Watching {look.later ? 'all' : 'these'} {many(rounds, 'round')} takes {watchTime(watch.early + (look.later ? watch.later : 0))}.</p>
  const key = JSON.stringify([look.patch, look.when, look.weapon, look.comp])
  const examples = <RoundExamples key={key + look.later} boxes={visible} habit={habit} later={look.later && !seen.narrowed} data={data} />
  if (data.permissions?.singleRounds === false) return examples
  const part = (p: Part) => <Boxes key={p + key + misses} boxes={visible.filter(b => b.part === p)} misses={misses}
    data={data} habit={habit} later={look.later} target={target?.name} />
  const rows = look.table ? <RoundTable boxes={visible} misses={misses} map={habit.map} data={data} /> : <>
      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1"><span className="hb-key" data-hit="true">They did it here</span><span className="hb-key" data-hit="false">We did not see it</span></p>
      {early.rounds > 0 && <>
        <h3 className="hb-part">{partName(early, 'early')}: {rate(early)}</h3>
        <p className="m-0">{shortPeriod(seen, 'early') || period(seen, 'early')}</p>
        {part('early')}
      </>}
      {look.later
        ? later.rounds > 0 && <>
            <h3 ref={after} tabIndex={-1} className="hb-part">{partName(later, 'later')}: {rate(later)}</h3>
            <p className="m-0">{shortPeriod(seen, 'later') || period(seen, 'later')}</p>
            {part('later')}
          </>
        : <button type="button" className="toggle justify-self-start" onClick={open}>{later.series === 1 ? 'Open the later match' : 'Open the later matches'}</button>}
    </>
  return <>
    {data.permissions?.dates !== false && <MatchStrip boxes={visible} pick={pick} />}
    <Devices habit={habit} boxes={visible} look={look} data={data} />
    {examples}
    <section ref={section} aria-labelledby="hb-rounds" className="grid gap-4" onKeyDown={e => {
      if (look.table && e.key === 'Escape') {
        e.currentTarget.querySelector('button')?.focus()
        go({ ...look, table: false })
      }
    }}>
      {controls}
      {long}
      {rows}
    </section>
  </>
}

function Answers({ habit, data, later }: { habit: Habit; data: HabitData; later: boolean }) {
  const [active, setActive] = useState(-1)
  const { all, expand, close, list: root } = useMore(`li:nth-child(${FEW + 1})`)
  // Answers pool every team that faced this setup, in all matches. Each row says which teams and dates.
  const list = data.answers.filter((a) => a.habitId === habit.id).sort((a, b) => b.count.hits - a.count.hits || a.count.rounds - b.count.rounds)
  if (!list.length && habit.side === 'attack') return null
  const side = habit.side === 'attack' ? 'defenders' : 'attackers'
  const lines = list.map(a => answerLine(a, habit, data, later))
  const shared = lines.length > 1 && lines.every(l => l.period === lines[0]!.period)
  const shown = all ? list : list.slice(0, FEW)
  const rings = shown.map((a): Estimate | undefined => {
    if (!later) return
    const row = data.landings?.answers.find(r => r.habitId === habit.id && r.agent === a.agent && r.ability === a.ability && r.window === a.window)
    const test = data.landings?.tests.find(t => t.ability === a.ability && t.passed)
    if (!row || !test || test.ring === null) return
    return { ...row.at, from: a.from, count: row.hits, radius: test.ring,
      name: `Near ${near(row.at, habit.map, data)}, ${row.hits} of ${row.throws} throws, ${span(a.count)}, our estimate.` }
  })
  const ring = rings[active]
  // A to Z, then AA, AB.
  const letter = (i: number): string => (i < 26 ? '' : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + i % 26)
  return (
    <section aria-labelledby="hb-answers">
      <details className="hb-fold">
        <summary id="hb-answers">What {side} used nearby</summary>
        <p className="m-0"><b>{habit.team} with {nice(habit.agent)}.</b> All first matches: {rate(habit.early)}, {period(habit, 'early')}.</p>
        {!list.length ? <p className="m-0">No nearby uses met the count rule.</p> : (
          <div className="hb-answers">
            <HabitMap world={data.worlds[habit.map]!} estimates={ring && [ring]} ring={{ spot: habit.spot, word: nice(habit.ability), count: habit.early.hits }} letters={shown.map((a, i) => ({ ...a.from, letter: letter(i) }))} label={`Example positions for ${side}: ${shown.map((a, i) => `${letter(i)}, ${nice(a.ability)}`).join('. ')}.`} />
            <div ref={root} onKeyDown={close}>
              <p className="mt-0 font-bold">One round can be in more than one row.</p>
              {shared && <p>{lines[0]!.period}.</p>}
              <ol className="m-0 grid list-none content-start gap-4 p-0">
                {lines.slice(0, shown.length).map((l, i) => (
                  <li key={i} tabIndex={i === FEW ? -1 : undefined} className="flex gap-3" onFocus={() => setActive(i)} onClick={() => setActive(i)}><Tag>{letter(i)}</Tag><div>
                    {rings[i] ? <button type="button" className="toggle" aria-pressed={active === i}>{l.what}</button> : <b className="text-xl">{l.what}</b>}
                    {ring && active === i && <p role="status" className="m-0 font-bold">Lands about here, our estimate<span className="sr-only">. {ring.name}</span></p>}
                    <p className="m-0">{l.often}{!shared && ` ${l.period}.`}{l.last && ` ${l.last}.`}</p><p className="m-0">{l.where}</p>
                    <Compare data={data} habit={habit} answer={list[i]!} />
                    {l.teams && <details><summary className="min-h-12 cursor-pointer py-3 font-bold">Teams counted</summary><p className="m-0">{l.teams.join(', ')}</p></details>}
                    {l.events && <details><summary className="min-h-12 cursor-pointer py-3 font-bold">Events on this map</summary><p className="m-0">{l.events}.</p></details>}
                  </div></li>
                ))}
              </ol>
              {list.length > shown.length && <button type="button" className="button mt-4" data-more="" onClick={expand}>Show all {list.length} rows</button>}
            </div>
          </div>
        )}
      </details>
    </section>
  )
}
const Tag = ({ children }: { children: ReactNode }) => <span className="hb-letter" aria-hidden="true">{children}</span>

function AllHabits({ data, now, later, visit }: { data: HabitData; now: string; later: boolean; visit: Visit }) {
  const { all, expand, close, list: root } = useMore(`li:nth-child(${FEW + 1}) button`)
  const list = spots(data)
  return (
    <details className="hb-fold mt-4">
      <summary>All habits, surest first</summary>
      {(later || !now) && <Changes data={data} />}
      <div ref={root} className="grid gap-4" onKeyDown={close}>
        <ol className="hb-all">
          {(all ? list : list.slice(0, FEW)).map((h) => (
            <li key={spotKey(h)}><button type="button" aria-current={spotKey(h) === now} onClick={() => visit(h)}>
              <b>{h.team}, {plain(h.ability)}</b>
              <span>{'at' in h && 'Standing spot, '}{nice(h.map)}, {h.side}</span>
              <span>{rate(h.early)}, {'at' in h ? when(h.early) : period(h, 'early')}</span>
              {later && 'range' in h && smallSample(h) && <span>Few rounds.</span>}
              {'range' in h && h.early.from && <span>Our estimate: {percents(h)} of rounds.</span>}
            </button></li>
          ))}
        </ol>
        {list.length > FEW && !all && <button type="button" className="button justify-self-start" data-more="" onClick={expand}>Show all {list.length} habits</button>}
      </div>
    </details>
  )
}

export function OwnPage({ data }: { data: HabitData }) {
  const [query, setQuery] = useSearchParams()
  const teams = menu({ map: '', agent: '' }, data).team
  const asked = query.get('own') ?? data.ownTeam
  const team = asked && teams.includes(asked) ? asked : ''
  const { current: h, chosen, rest } = ourChoices(data, team, query.get('habit'))
  const top = useRef<HTMLElement>(null)
  const picker = (
    <Choose name="Our team" value={team} onPick={own => setQuery({ view: 'us', own })}>
      {!team && <option value="" disabled>Choose a team</option>}
      {teams.map(t => <option key={t} value={t}>{t}</option>)}
    </Choose>
  )
  const tag = data.madeUp && <span className="tag">Made-up season</span>
  if (!h) return (
    <section className="card" aria-label="Our own habits">
      <div className="grid gap-3">
        {picker}
        <p role="status" className="m-0">{tag} {team ? 'No habits for this team yet.' : 'Choose your team above to see its habits.'}</p>
      </div>
    </section>
  )

  const params = new URLSearchParams({ habit: h.id, later: '1', on: query.get('on') ?? '' })
  const look = read(params, data)
  const seen = find(look, data)
  const few = smallSample(h)
  const dates = look.later ? matchDates(h, data.permissions) : []
  const [askedDate, extra] = query.getAll('since')
  const since = askedDate && extra === undefined && dates.includes(askedDate) ? askedDate : ''
  const show = (on: Part, date: string) => setQuery({ view: 'us', own: team, habit: h.id, on, ...(date && { since: date }) })
  const canAttack = h.side === 'defence' && (data.ready.includes(h.id) || (!data.permissions && h.id === ourTurret))
  const choice = (item: Habit) => (
    <button key={item.id} type="button" className="toggle" onClick={() => {
      setQuery({ view: 'us', own: team, habit: item.id })
      top.current?.focus()
    }}>{nice(item.ability)}, {nice(item.map)}, {item.side}</button>
  )
  return (
    <section className="card hb-own" ref={top} tabIndex={-1} aria-label="Our own habits">
      <div className="hb-words">
        {picker}
        <p className="m-0">{tag} {nice(h.map)}, {h.side}.</p>
        <h2 className="hb-who" aria-live="polite" aria-atomic="true">
          {few ? 'Too few rounds to say.' : ourLine(h, data)}
        </h2>
        {!few && <CloseCounts habit={h} data={data} />}
        {!few && <p className="m-0">{period(h, 'early')}.</p>}
        {!few && <p className="m-0 text-xl font-bold">{ourNow(h)} <span className="text-base font-normal">{eventsAndPatches(h.boxes, 'later')}</span></p>}
        {few && <p className="m-0">{sentence(h, data)} First: {rate(h.early)}, {period(h, 'early')}. Later: {rate(h.later)}, {period(h, 'later')}.</p>}
        <WhichRounds habit={h} data={data} later />
        {dates.length > 0 && <details key={h.id} className="hb-fold" open={!!since}>
          <summary>Did we change?</summary>
          <Choose name="Match date" value={since} onPick={date => show(look.on, date)}>
            <option value="">Choose a date</option>
            {dates.map(d => <option key={d} value={d}>{day(d)}</option>)}
          </Choose>
          <p className="mt-2 mb-0" role="status">{since && splitRounds(h.boxes, since).line}</p>
        </details>}
        <Elsewhere habit={h} data={data} later />
        {!few && canAttack && <PairCredit id={h.id} data={data} />}
        {!few && canAttack && data.estimated?.includes(h.id) && <p className="m-0">Practice includes an estimated entry time.</p>}
      </div>
      {seen.kind === 'habit' && <HabitFloor look={look} seen={seen} data={data} go={next => show(next.on, since)} />}
      <div className="hb-comparison">
        <p className="m-0"><b>Our team, first matches:</b> {rate(h.early)}, {period(h, 'early')}.</p>
        {seen.kind === 'habit' ? <Facts look={look} seen={seen} data={data} /> : <p className="m-0"><b>Other teams:</b> {rate(h.others)}, {totalPeriod(h.others, h.map, data)}.</p>}
        {!few && (canAttack
          ? <Link className="button col-span-full justify-self-start" to={`/?habit=${h.id}`}>{h.state === 'dead' ? 'Play an old round as the attackers' : 'Play as the attackers'}</Link>
          : <p className="m-0 col-span-full">No practice round shows this spot from the other side.</p>)}
        <div className="col-span-full flex flex-wrap items-center gap-2">
          <b>{ourQuestion}</b>
          <Copy key={h.id} label="Copy" text={() => ourText(h, data)} />
        </div>
      </div>
      {chosen.length + rest.length > 0 && <nav aria-label="More of our habits" className="flex flex-wrap gap-2">
        {chosen.map(choice)}
        {rest.length > 0 && <details key={team} className="hb-fold w-full">
          <summary>All our habits ({rest.length})</summary>
          <div className="flex flex-wrap gap-2">{rest.map(choice)}</div>
        </details>}
      </nav>}
    </section>
  )
}
