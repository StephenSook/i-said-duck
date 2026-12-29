import type { Habit } from '@duck/contracts'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { SourceTag } from '../ui/SourceTag.tsx'
import { middle } from './cluster.ts'
import { closeSpots, countOf, find, isWeapon, menu, read, slice, theirHabits, write, type Look } from './count.ts'
import { Choose, Filters } from './Filters.tsx'
import { HabitMap, type Letter } from './HabitMap.tsx'
import type { HabitData } from './join.ts'
import { smallSample } from './own.ts'
import { ANSWER_CLOSE } from './rule.ts'
import { near, nice, rate, span } from './say.ts'

function spots(habits: Habit[], look: Look, data: HabitData) {
  const filtered = look.patch || look.when || look.weapon || look.comp
  let few = false
  const list = habits.flatMap(h => {
    const count = filtered ? countOf(slice(h, look), look.on) : h[look.on]
    if (!count.rounds) return []
    if (smallSample({ ...h, [look.on]: count })) {
      few = true
      return []
    }
    if (count.hits < 2 || !h.spot.length) return []
    const c = data.permissions?.dates === false || !count.to ? { ...count, from: '' } : count
    const line = `${h.team}, ${nice(h.ability)}, ${rate(c)}, ${span(c) || 'Dates unavailable'}.`
    return [{ at: middle(h.spot), habit: h, line }]
  })
  return { list, few }
}

function missing(look: Look, data: HabitData) {
  if (isWeapon(look.ability)) return 'Weapon totals do not show a repeated spot.'
  if (look.ability) {
    const result = find(look, data)
    if (result.kind === 'stand') return <Link className="button" to={`?${write(look)}`}>Show where they stand</Link>
    if (result.kind === 'empty' && result.why === 'unsearched') return 'No standing spot count is available.'
    if (result.kind === 'empty' && result.why === 'few') return 'Too few rounds to say.'
    if (result.kind === 'empty' && result.why === 'unrecorded') return 'The season does not record this ability.'
  }
  return `No repeated spots for ${look.team} on ${look.side} with these filters.`
}

export default function Both({ data }: { data: HabitData }) {
  const [query, setQuery] = useSearchParams()
  const look = read(query, data)
  const [open, setOpen] = useState(!!(look.agent || look.patch || look.when || look.weapon || look.comp))
  const teams = menu(look, data).team
  const asked = query.get('own') ?? data.ownTeam
  const own = asked && teams.includes(asked) ? asked : ''
  function go(next: Look, team = own) {
    const params = write(next)
    params.set('view', 'both')
    params.set('own', team)
    setQuery(params, { replace: true })
  }

  const world = data.worlds[look.map]
  const side = look.side === 'defence' ? 'attack' : 'defence'
  const them = spots(theirHabits(look, data), look, data)
  const us = spots(data.habits.filter(h => h.team === own && own !== look.team &&
    h.map === look.map && h.side === side), look, data)
  const place = (at: { x: number; y: number }) => near(at, look.map, data) || nice(look.map)
  const pairs = them.list.flatMap(t => us.list
    .filter(u => closeSpots(t.habit, u.habit))
    .map(u => ({ t, u, at: middle([t.at, u.at]) })))
  const letters: Letter[] = [
    ...pairs.map((pair, i) => ({ ...pair.at, letter: String(i + 1) })),
    ...them.list.map(s => ({ ...s.at, letter: 'T', team: 'them' as const })),
    ...us.list.map(s => ({ ...s.at, letter: 'U', team: 'us' as const })),
  ]
  const paired = new Set(pairs.flatMap(p => [p.t, p.u]))
  const other = [...them.list, ...us.list].filter(s => !paired.has(s))
  function status() {
    if (!own) return 'Choose our team.'
    if (own === look.team) return 'Choose two different teams.'
    if (!world) return 'No floor for this map.'
    if (them.few || us.few) return pairs.length ? 'Too few rounds to compare some spots.' : 'Too few rounds to say.'
    if (!them.list.length) return missing(look, data)
    if (!us.list.length) return `No repeated spots for ${own} on ${side} with these filters.`
    return pairs.length ? '' : 'No spots are close with these filters.'
  }
  const message = status()

  return (
    <section className="card wrap-anywhere" aria-label="Both teams">
      <Filters both look={look} data={data} open={open} onOpen={() => setOpen(!open)} go={go} />
      <div className="hb-main">
        <div className="hb-words">
          <Choose name="Our team" value={own} onPick={team => go(look, team)}>
            {!own && <option value="" disabled>Choose a team</option>}
            {teams.map(team => <option key={team} value={team}>{team}</option>)}
          </Choose>
          <h2 className="hb-who">{nice(look.map)}</h2>
          <div className="flex items-center gap-2"><b className="grid size-8 shrink-0 place-items-center bg-deep-coral text-white">T</b> Them, {look.team} on {look.side}</div>
          {own && <div className="flex items-center gap-2"><b className="grid size-8 shrink-0 place-items-center rounded-full bg-deep-sky text-white">U</b> Us, {own} on {side}</div>}
          <div className="hb-swap justify-self-start" role="group" aria-label="Matches">
            {(['early', 'later'] as const).map(on => <button key={on} type="button" aria-pressed={look.on === on}
              onClick={() => go({ ...look, on, later: on === 'later' })}>{on === 'early' ? 'First' : 'Later'}</button>)}
          </div>
          <p className="m-0">Numbers mark spots up to {ANSWER_CLOSE} metres apart.</p>
          <p className="m-0">We count each team separately because they may have faced other teams.</p>
        </div>
        {world && <div className="hb-side">
          <HabitMap world={world} letters={letters} label={`${nice(look.map)}. Spots listed below.`} />
          <div className="hb-foot"><SourceTag from="drawn" /><SourceTag from="counted" madeUp={data.madeUp} /></div>
        </div>}
      </div>
      <div aria-live="polite">
        {message && <p className="m-0 font-bold">{message}</p>}
        {!!pairs.length && <ol aria-label="Close spots" className="m-0 grid list-decimal gap-3 pl-6">
          {pairs.map(({ t, u, at }, i) => <li key={i}>
            <b>{place(at)}.</b> They: {t.line} We: {u.line}
          </li>)}
        </ol>}
        {!!other.length && <ul aria-label="Other spots" className="m-0 mt-3 grid list-disc gap-3 pl-6">
          {other.map((s, i) => <li key={i}><b>{place(s.at)}.</b> {s.line}</li>)}
        </ul>}
      </div>
    </section>
  )
}
