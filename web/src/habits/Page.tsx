import { ourTurret } from '../us.ts'
import recounts from './recounts.json' with { type: 'json' }
import { ourHabits, ourLine, ourNow, smallSample } from './own.ts'
import type { Count, Habit, WeaponView } from '@duck/contracts'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { SourceTag } from '../ui/SourceTag.tsx'
import { middle } from './cluster.ts'
import { find, isWeapon, menu, read, strongest, write, type Look, type Part, type Seen } from './count.ts'
import type { HabitData } from './join.ts'
import { useMore } from './useMore.ts'
import { Choose, Filters } from './Filters.tsx'
import { HabitMap, type Mark } from './HabitMap.tsx'
import { OldNote } from './OldNote.tsx'
import { Boxes, RoundExamples, RoundTable, WeaponTable, partName } from './Rounds.tsx'
import { EARLY_ROUNDS } from './rule.ts'
import { WINDOW, answerLine, empty, held, holds, kept, moves, nice, oldNotes, patches, plain, rate, sentence, sure, when } from './say.ts'

const NO_FIRST = 'No first rounds fit these filters.'
const FEW = 8   // habits in the list before "Show all"

export function Page({ data }: { data: HabitData }) {
  const [query, setQuery] = useSearchParams()
  const look = read(query, data)
  const seen = find(look, data)
  const [more, setMore] = useState(() => ['agent', 'patch', 'when', 'weapon', 'comp'].some((k) => query.get(k)))
  const top = useRef<HTMLElement>(null)
  const go = (next: Look, step = false) => {
    const params = write(next)
    if (query.has('own')) params.set('own', query.get('own')!)
    setQuery(params, { replace: !step })
  }
  /** Another view from further down the page: go there, and go up to it. */
  const visit = (next: Look) => { go(next, true); scrollTo({ top: 0 }); top.current?.focus({ preventScroll: true }) }
  const to = (v: Pick<Habit, 'team' | 'map' | 'side' | 'ability'>) => ({ ...look, team: v.team, map: v.map, side: v.side, ability: v.ability, agent: '', patch: '', when: '', weapon: '', comp: '', later: false, on: 'early', table: false }) as Look
  const say = look.side === 'defence' ? 'attackers' : 'defenders'
  const now = seen.kind === 'weapon' ? '' : seen.habit?.id ?? ''
  // A note tells both numbers, so it waits while its own later matches are still shut.
  const notes = oldNotes(data).filter((n) => n.habit.id !== now || look.later)

  return (
    <>
      <section ref={top} tabIndex={-1} aria-label="The habit" className="card" data-view={String(query)} data-seen={seen.kind === 'empty' ? seen.why : seen.kind}>
        <Filters look={look} data={data} open={more} onOpen={() => setMore(!more)} go={go} />
        <div className="hb-main">
          <div className="hb-words" aria-live="polite">
            {seen.kind === 'habit' && <HabitWords look={look} seen={seen} data={data} go={go} />}
            {seen.kind === 'weapon' && <WeaponWords view={seen.view} data={data} />}
            {seen.kind === 'empty' && <EmptyWords look={look} seen={seen} data={data} go={visit} visit={(h) => visit(to(h))} />}
          </div>
          <Floor look={look} seen={seen} data={data} go={go} visit={(h) => visit(to(h))} />
          {seen.kind === 'habit' && <Facts look={look} seen={seen} data={data} />}
          {seen.kind === 'weapon' && <WeaponFacts view={seen.view} data={data} />}
        </div>
      </section>

      <div className="hb-below">
        <div className="grid content-start gap-12">
          {seen.kind === 'habit' && (
            <RoundExamples key={String(query)} boxes={seen.boxes.filter((box) => look.later || box.part === 'early')} map={seen.habit.map} data={data} />
          )}
          {seen.kind !== 'empty' && (
            <section aria-labelledby="hb-rounds" className="grid gap-4" onKeyDown={e => {
              if (look.table && e.key === 'Escape') {
                e.currentTarget.querySelector('button')?.focus()
                go({ ...look, table: false })
              }
            }}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="hb-rounds" className="hb-title">{seen.kind === 'habit' ? 'Every round' : 'The counts'}</h2>
                {seen.kind === 'habit' && <button type="button" className="button hb-soft" aria-pressed={look.table} onClick={() => go({ ...look, table: !look.table })}>{look.table ? 'Show as boxes' : 'Show as a table'}</button>}
              </div>
              {seen.kind === 'weapon' ? <>
                <p className="m-0">Only totals are available for this weapon.</p>
                <WeaponTable view={seen.view} data={data} />
              </> : <EveryRound look={look} seen={seen} data={data} go={go} />}
            </section>
          )}
          {seen.kind === 'habit' && <Answers habit={seen.habit} data={data} say={say} />}
        </div>
        <div className="grid content-start gap-12">
          {notes.map((n) => (
            <section key={n.keptBy} className="grid gap-2" aria-label={`For ${n.keptBy}`}>
              <p className="m-0"><b>For {n.keptBy}</b>{n.madeUp && <span className="tag ml-2">Made up</span>}</p>
              <p className="m-0 text-xl leading-snug font-black">{n.say}</p>
              <p className="m-0 text-base">{n.more}</p>
              {n.habit.id !== now && <button type="button" className="button hb-soft justify-self-start" onClick={() => visit({ ...to(n.habit), later: true })}>Show it on the map</button>}
            </section>
          ))}
          {seen.kind === 'habit' && (
            <section className="grid gap-3" aria-labelledby="hb-sure"><h2 id="hb-sure" className="hb-title">How sure is this</h2>
              {seen.narrowed && <p className="m-0">This uses all first and later matches.</p>}
              <ul className="hb-list">{sure(seen.habit).map((line) => <li key={line}>{line}</li>)}</ul>
            </section>
          )}
          <section className="grid gap-3" aria-labelledby="hb-old"><h2 id="hb-old" className="hb-title">Check an old note</h2>
            <OldNote look={look} data={data} onShow={(note) => visit({ ...to(note), later: true })} />
          </section>
        </div>
      </div>
      <AllHabits data={data} now={now} visit={(h) => visit(to(h))} />
    </>
  )
}

type Of<K extends Seen['kind']> = Extract<Seen, { kind: K }>
type Visit = (h: Pick<Habit, 'team' | 'map' | 'side' | 'ability'>) => void

function Floor({ look, seen, data, go, visit }: { look: Look; seen: Seen; data: HabitData; go: (next: Look) => void; visit: Visit }) {
  const world = data.worlds[look.map] ?? Object.values(data.worlds)[0]!
  const known = look.map in data.worlds
  if (seen.kind === 'weapon') return (
    <div className="hb-side">
      <HabitMap world={world} marks={seen.view.cells} merge="max" label={`${seen.view.team}, ${seen.view.weapon}. ${rate(seen.view.held)}.`} />
      <div className="hb-foot"><SourceTag from="drawn" /><p className="hb-legend">Each number: rounds they held it there. 8+ means 8 or more.</p></div>
    </div>
  )
  if (seen.kind === 'empty') {
    const others = known ? data.habits.filter((h) => h.team === look.team && h.map === look.map && h.ability !== look.ability) : []
    return (
      <div className="hb-side">
        <HabitMap world={world} label={`${known ? nice(look.map) : 'No map'}. Nothing is marked.`} doors={others.map((h) => ({ id: h.id, at: middle(h.spot), say: nice(h.ability), go: () => visit(h) }))} />
        <div className="hb-foot"><SourceTag from="drawn" /><p className="hb-legend">{others.length ? 'What this team does do here. Press one.' : 'Nothing is marked on this map.'}</p></div>
      </div>
    )
  }
  return <HabitFloor look={look} seen={seen} data={data} go={go} />
}

function HabitFloor({ look, seen, data, go }: { look: Look; seen: Of<'habit'>; data: HabitData; go: (next: Look) => void }) {
  const world = data.worlds[look.map] ?? Object.values(data.worlds)[0]!
  const { habit, boxes } = seen
  const on = look.later && !seen.early.rounds ? 'later' : look.on
  const count = seen[on]
  const mine = boxes.filter((b) => b.part === on && b.stood && !b.there && (!look.when || b.window === look.when))
  const marks: Mark[] = mine.map((b) => ({ ...b.stood!, count: 1 }))
  // Without places in the rounds, the squares counted over all first rounds are the next best thing.
  const spot = middle(habit.spot)
  const loose = !boxes.some((b) => b.stood) && look.on === 'early' && !seen.narrowed ? habit.cells.filter((c) => Math.hypot(c.x - spot.x, c.y - spot.y) > 4) : []
  return (
    <div className="hb-side">
      <HabitMap world={world} marks={[...marks, ...loose]} ring={{ spot: habit.spot, word: nice(habit.ability), count: count.hits }} label={`${nice(look.map)}, ${look.on === 'early' ? 'first' : 'later'} matches. ${count.rounds ? `${rate(count)}, ${when(count)}.` : NO_FIRST}`} />
      <div className="hb-foot"><SourceTag from="drawn" />{!seen.early.rounds ? <p className="hb-legend">{look.later ? partName(seen.later, 'later') : NO_FIRST}</p> : look.later ? (
        <div className="hb-swap" role="group" aria-label="What the map shows">
          {(['early', 'later'] as Part[]).map((p) => <button key={p} type="button" aria-pressed={look.on === p} onClick={() => go({ ...look, on: p })}>{partName(seen[p], p)}</button>)}
        </div>
      ) : <p className="hb-legend">Each number: rounds they used it there. Darker is more often.</p>}</div>
    </div>
  )
}

const plainRate = (c: Count) => `${c.hits.toLocaleString('en-US')} of ${c.rounds.toLocaleString('en-US')}`
/** A big count. The size follows the longest of the numbers beside each other, so 1,284 of 1,284 still fits and both look the same. */
function Big({ count, beside = count, gone = false }: { count: Count; beside?: Count; gone?: boolean }) {
  const text = plainRate(count)
  return (
    <p className="hb-big" style={{ '--n': Math.max(text.length, plainRate(beside).length) } as CSSProperties}>
      {gone ? <><s className="hb-gone">{text}</s><span className="sr-only"> no longer holds</span></> : text}<small>{count.rounds === 1 ? 'round' : 'rounds'}</small>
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

function HabitWords({ look, seen, data, go }: { look: Look; seen: Of<'habit'>; data: HabitData; go: (next: Look, step?: boolean) => void }) {
  const { habit, early, later, narrowed } = seen
  const state = holds(habit)
  const earlier: Record<string, string> = recounts.earlier
  const changed = data.madeUp && earlier[habit.id] && earlier[habit.id] !== habit.state
  const [after, open] = useOpen<HTMLDivElement>(look, go)
  const ready = data.ready.includes(habit.id)
  return (
    <>
      <div className="grid gap-1">
        <SourceTag from="counted" madeUp={data.habitMadeUp[habit.id]!} />
        <h2 className="hb-who">{sentence(habit, data)}</h2>
      </div>
      <div className="hb-counts">
        <div data-early={`${early.hits}/${early.rounds}`}>
          {early.rounds ? <>
            <Big count={early} beside={later} gone={look.later && later.rounds > 0 && habit.state === 'dead' && !narrowed} />
            <p>{when(early)}</p>
          </> : <p>{NO_FIRST}</p>}
        </div>
        {look.later ? (
          <div ref={after} tabIndex={-1} data-later={`${later.hits}/${later.rounds}`}>
            {later.rounds ? <><Big count={later} beside={early} /><p>{when(later)}</p></> : <p>{narrowed ? 'No later rounds fit these filters.' : 'No later matches yet.'}</p>}
          </div>
        ) : (
          <div><button type="button" className={`button ${ready ? 'hb-soft' : ''}`} onClick={open}>{later.series === 1 ? 'Open the later match' : 'Open the later matches'}</button><p>Does it still hold?</p></div>
        )}
      </div>
      <div className="hb-state">
        {look.later && later.rounds > 0 && (narrowed
          ? <p>Clear the extra filters to see if it still holds.</p>
          : <>
              <p data-state={habit.state}><b>{state.word}</b> {state.more}</p>
              {changed && <p>The answer changes if we start the later matches one match earlier.</p>}
            </>)}
      </div>
      {ready && <Link className="button hb-go" to={`/?habit=${habit.id}`}>Practise this</Link>}
    </>
  )
}

/** What stands beside the count: the other teams, the patch, the event, and what makes the count weak. */
function Facts({ look, seen: { habit, boxes, narrowed }, data }: { look: Look; seen: Of<'habit'>; data: HabitData }) {
  const early = boxes.filter((b) => b.part === 'early')
  const all = (get: (b: (typeof early)[number]) => string) => [...new Set(early.map(get).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const patch = all((b) => b.patch)
  const events = all((b) => b.event)
  const only = [look.patch && plain(patches(look.patch)), look.when && (WINDOW[look.when as keyof typeof WINDOW] ?? look.when), look.weapon && `${plain(look.weapon)} in hand`, look.comp && `line-up ${look.comp.split(',').map(nice).join(', ')}`].filter(Boolean)
  return (
    <div className="hb-facts">
      <SourceTag from="counted" madeUp={data.habitMadeUp[habit.id]!} />
      <p><b>Other teams{narrowed && ', all rounds'}:</b> {rate(habit.others)}, {when(habit.others)}.</p>
      {narrowed && <p><b>Only {only.join(', ')}.</b> In all first rounds: {rate(habit.early)}, {when(habit.early)}.</p>}
      {!!(events.length || patch.length) && <p>{[events.length > 2 ? `${events.length} events` : events.join(', '), patch.length > 0 && patches(patch.length > 1 ? `${patch[0]} to ${patch.at(-1)}` : patch[0]!)].filter(Boolean).join('. ')}.</p>}
      {(habit.thin || habit.quality === '1hz' || (narrowed && early.length < EARLY_ROUNDS)) && (
        <p className="flex flex-wrap gap-2">
          {narrowed && early.length < EARLY_ROUNDS && <span className="tag">Few rounds with these filters</span>}
          {habit.thin && <span className="tag">Thin: one match holds it up</span>}
          {habit.quality === '1hz' && <span className="tag">Positions read once a second</span>}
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
      <div><Big count={view.held} /><p className="m-0 text-base">{when(view.held)}</p></div>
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
        <li>{moves(view)}</li>
      </ul>
    </div>
  )
}

function EmptyWords({ look, seen, data, go, visit }: { look: Look; seen: Of<'empty'>; data: HabitData; go: (next: Look) => void; visit: Visit }) {
  const { say, more } = empty(seen, look, data)
  const extra = !!(look.patch || look.when || look.weapon || look.comp) && !isWeapon(look.ability)
  const best = strongest(data.habits).filter((h) => h.early.hits)
  const theirs = best.find((h) => h.team === look.team)
  return (
    <>
      <div className="grid gap-1">
        {/* What the data does not record was not counted, so it gets no tag. */}
        {seen.why !== 'unrecorded' && <SourceTag from="counted" madeUp={seen.habit ? data.habitMadeUp[seen.habit.id]! : data.triedMadeUp} />}
        <h2 className="hb-who" data-empty={seen.why}>{say}</h2>
      </div>
      <p className="m-0">{more}</p>
      {seen.habit && seen.count && !look.later && <button type="button" className="button justify-self-start" onClick={() => go({ ...look, later: true })}>Open the later matches</button>}
      {extra ? <button type="button" className="button justify-self-start" onClick={() => go({ ...look, patch: '', when: '', weapon: '', comp: '' })}>Clear the extra filters</button>
        : best[0] && <button type="button" className="button justify-self-start" onClick={() => visit(theirs ?? best[0]!)}>{theirs ? 'Show their strongest habit' : 'Show the strongest habit'}</button>}
    </>
  )
}

function EveryRound({ look, seen, data, go }: { look: Look; seen: Of<'habit'>; data: HabitData; go: (next: Look, step?: boolean) => void }) {
  const { habit, boxes, early, later } = seen
  const part = (p: Part) => boxes.filter((b) => b.part === p)
  const [after, open] = useOpen<HTMLHeadingElement>(look, go)
  if (look.table) return <RoundTable boxes={look.later ? boxes : part('early')} map={habit.map} data={data} />
  const key = `${habit.id} ${look.patch} ${look.when} ${look.weapon} ${look.comp}`
  return (
    <>
      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1"><span className="hb-key" data-hit="true">They did it here</span><span className="hb-key" data-hit="false">They did not</span></p>
      {early.rounds > 0 && <>
        <h3 className="hb-part">{partName(early, 'early')}: {rate(early)}</h3>
        <Boxes key={`early ${key}`} boxes={part('early')} map={habit.map} data={data} />
      </>}
      {look.later
        ? later.rounds > 0 && <><h3 ref={after} tabIndex={-1} className="hb-part">{partName(later, 'later')}: {rate(later)}</h3><Boxes key={`later ${key}`} boxes={part('later')} map={habit.map} data={data} /></>
        : <button type="button" className="button hb-soft justify-self-start" onClick={open}>{later.series === 1 ? 'Open the later match' : 'Open the later matches'}</button>}
    </>
  )
}

function Answers({ habit, data, say }: { habit: Habit; data: HabitData; say: string }) {
  const list = data.answers.filter((a) => a.habitId === habit.id).sort((a, b) => b.count.hits / b.count.rounds - a.count.hits / a.count.rounds)
  const letter = (i: number) => String.fromCharCode(65 + i)
  return (
    <section className="grid gap-4" aria-labelledby="hb-answers">
      <h2 id="hb-answers" className="hb-title">What {say} did about it</h2>
      <p className="m-0">All first matches: {rate(habit.early)}, {when(habit.early)}.</p>
      {!list.length ? <p className="m-0">No ability was used against it often enough to count.</p> : (
        <div className="hb-answers">
          <HabitMap world={data.worlds[habit.map]!} ring={{ spot: habit.spot, word: nice(habit.ability), count: habit.early.hits }} letters={list.map((a, i) => ({ ...a.from, letter: letter(i) }))} label={`Where ${say} stood: ${list.map((a, i) => `${letter(i)}, ${nice(a.ability)}`).join('. ')}.`} />
          <ol className="m-0 grid list-none content-start gap-4 p-0">
            {list.map((a, i) => { const l = answerLine(a, habit, data); return (
              <li key={i} className="flex gap-3"><Tag>{letter(i)}</Tag><div><b className="text-xl">{l.what}</b><p className="m-0">{l.often}</p><p className="m-0">{l.where}</p></div></li>
            ) })}
          </ol>
        </div>
      )}
    </section>
  )
}
const Tag = ({ children }: { children: ReactNode }) => <span className="hb-letter" aria-hidden="true">{children}</span>

function AllHabits({ data, now, visit }: { data: HabitData; now: string; visit: Visit }) {
  const { all, expand, close, list: root } = useMore(`li:nth-child(${FEW + 1}) button`)
  const list = strongest(data.habits)
  return (
    <section className="mt-12 grid gap-4" aria-labelledby="hb-all">
      <h2 id="hb-all" className="hb-title">All habits, strongest first</h2>
      <div ref={root} className="grid gap-4" onKeyDown={close}>
        <ol className="hb-all">
          {(all ? list : list.slice(0, FEW)).map((h) => (
            <li key={h.id}><button type="button" aria-current={h.id === now} onClick={() => visit(h)}><b>{h.team}, {plain(h.ability)}</b><span>{nice(h.map)}, {h.side}</span><span>{rate(h.early)}, {when(h.early)}</span></button></li>
          ))}
        </ol>
        {list.length > FEW && !all && <button type="button" className="button justify-self-start" data-more="" onClick={expand}>Show all {list.length} habits</button>}
      </div>
    </section>
  )
}

export function OwnPage({ data }: { data: HabitData }) {
  const [query, setQuery] = useSearchParams()
  const teams = menu({ map: '', agent: '' }, data).team
  const asked = query.get('own') ?? data.ownTeam
  const team = asked && teams.includes(asked) ? asked : ''
  const list = ourHabits(data, team)
  const h = list.find(item => item.id === query.get('habit')) ?? list[0]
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
  const canAttack = h.side === 'defence' && (data.ready.includes(h.id) || h.id === ourTurret)
  return (
    <section className="card hb-own" ref={top} tabIndex={-1} aria-label="Our own habits">
      <div className="hb-words">
        {picker}
        <p className="m-0">{tag} {nice(h.map)}, {h.side}.</p>
        <h2 className="hb-who" aria-live="polite" aria-atomic="true">
          {few ? 'Too few rounds to say.' : ourLine(h, data, h === list[0])}
        </h2>
        {!few && <p className="m-0 text-xl font-bold">{ourNow(h)}</p>}
        {few && <p className="m-0">{sentence(h, data)} First: {rate(h.early)}, {when(h.early)}. Later: {rate(h.later)}, {when(h.later)}.</p>}
      </div>
      {seen.kind === 'habit' && <HabitFloor look={look} seen={seen} data={data} go={next => setQuery({ view: 'us', own: team, habit: h.id, on: next.on })} />}
      <div className="hb-comparison">
        <p className="m-0"><b>Our team, first matches:</b> {rate(h.early)}, {when(h.early)}.</p>
        {seen.kind === 'habit' ? <Facts look={look} seen={seen} data={data} /> : <p className="m-0"><b>Other teams:</b> {rate(h.others)}, {when(h.others)}.</p>}
        {!few && (canAttack
          ? <Link className="button col-span-full justify-self-start" to={`/?habit=${h.id}`}>Play as the attackers</Link>
          : <p className="m-0 col-span-full">No practice round shows this spot from the other side.</p>)}
      </div>
      {list.length > 1 && <nav aria-label="More of our habits" className="flex flex-wrap gap-2">
        {list.filter(item => item !== h).map(item => (
          <button key={item.id} type="button" className="button hb-soft" onClick={() => {
            setQuery({ view: 'us', own: team, habit: item.id })
            top.current?.focus()
          }}>{nice(item.ability)}, {nice(item.map)}, {item.side}</button>
        ))}
      </nav>}
    </section>
  )
}
