import { useSearchParams } from 'react-router'
import { useId } from 'react'
import { madeUp } from '../content.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { Shell } from '../ui/Shell.tsx'
import { dates, day, habitLine, share } from '../ui/words.ts'

const FILTERS = [['team', 'Opponent'], ['map', 'Map'], ['side', 'Side'], ['ability', 'Ability'], ['agent', 'Agent'], ['patch', 'Patch']] as const
const STATE = { alive: 'Still there', dead: 'Mostly gone', unclear: 'Too few to say' } as const

export function Habits() {
  const id = useId()
  const [query, setQuery] = useSearchParams()
  const wanted = (key: string) => query.get(key) ?? ''
  const fits = madeUp.habits.filter((h) => FILTERS.every(([key]) => !wanted(key) || h[key] === wanted(key)))
    .sort((a, b) => b.range[0] - a.range[0])
  const habit = fits.find((h) => h.id === wanted('habit')) ?? fits[0]
  const set = (key: string, value: string) => setQuery((old) => {
    const next = new URLSearchParams(old)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'habit') next.delete('habit')
    return next
  }, { replace: true })

  return (
    <Shell tone="sky" title="Habit map">
      <h1 className="title title-lg">Habit map</h1>
      <div className="mb-4 flex flex-wrap gap-3">
        {FILTERS.map(([key, name]) => (
          <label key={key} className="grid gap-1" htmlFor={`${id}-${key}`}><b>{name}</b>
            <select id={`${id}-${key}`} className="pick" value={wanted(key)} onChange={(e) => set(key, e.target.value)}>
              <option value="">All</option>
              {[...new Set(madeUp.habits.map((h) => h[key]))].map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
        ))}
      </div>
      {!habit ? (
        <div className="card grid justify-items-start gap-3"><p className="m-0">No matches in the data for these filters.</p><button type="button" className="button" onClick={() => setQuery({}, { replace: true })}>Clear the filters</button></div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          <div className="card lg:col-span-8">
            <MapView world={madeUp.world} clear={habit.spot} label={`${habit.team}, ${habit.ability}. ${share(habit.early)}.`}>
              {habit.cells.map((c, i) => <g key={i}><circle cx={c.x} cy={c.y} r={1.2 + Math.sqrt(c.count) / 2.4} fill="#0067b8" fillOpacity={0.25 + 0.6 * (c.count / habit.early.rounds)} /><text x={c.x} y={c.y + 0.8} textAnchor="middle" fontSize={2.2} fill="#0a1a33" stroke="#fff" strokeWidth={0.5} paintOrder="stroke">{c.count}</text></g>)}
              <Spot points={habit.spot} word={habit.ability} bare />
            </MapView>
            <p className="mt-3 mb-0 text-base">Each number is how often they set it there in the first matches. The mark is where the player stood.</p>
          </div>
          <div className="grid gap-4 lg:col-span-4">
            <div className="card grid gap-3">
              <span className="tag justify-self-start">{STATE[habit.state]}{habit.thin && ', thin sample'}</span>
              <p className="m-0 text-2xl leading-tight font-black">{habit.team}, {habit.ability.toLowerCase()}: {habit.state === 'dead' ? <s>{share(habit.early)}</s> : share(habit.early)}</p>
              <p className="m-0 text-base">{dates(habit.early)}. The true rate is likely {Math.round(habit.range[0] * 100)}% to {Math.round(habit.range[1] * 100)}%.</p>
              <p className="m-0">{habitLine(habit)}</p>
              <p className="m-0 text-base">Other teams: {share(habit.others)}, {dates(habit.others)}.</p>
            </div>
            {fits.length > 1 && (
              <fieldset className="card m-0 grid gap-2 border-0"><legend className="sr-only">Habits that fit</legend>
                {fits.map((h) => <label key={h.id} className="choice"><input type="radio" name={id} checked={h.id === habit.id} onChange={() => set('habit', h.id)} /><span>{h.team}, {h.ability.toLowerCase()}, {share(h.early)}</span></label>)}
              </fieldset>
            )}
          </div>
          <div className="card grid gap-3 lg:col-span-12">
            <h2 className="m-0 text-xl font-black">One box per round</h2>
            <div className="flex flex-wrap gap-4">
              {[...new Set(habit.boxes.map((b) => b.match))].map((m) => {
                const boxes = habit.boxes.filter((b) => b.match === m)
                return (
                  <div key={m}><p className="m-0 text-base">{boxes[0]!.date && day(boxes[0]!.date)}{boxes[0]!.part === 'later' && ', later'}</p>
                    <div className="flex max-w-60 flex-wrap gap-1">{boxes.map((b, i) => <span key={i} className={`inline-block size-5 rounded-sm border-2 border-ink ${b.hit ? 'bg-deep-sky' : 'bg-white'}`} />)}</div>
                    <p className="m-0 text-base">{boxes.filter((b) => b.hit).length} of {boxes.length}</p>
                  </div>
                )
              })}
            </div>
            <details><summary className="min-h-12 cursor-pointer font-black">Show it as a table</summary>
              <table className="w-full text-left"><thead><tr><th>Match</th><th>Date</th><th>Opponent</th><th>Set it here</th><th>Rounds</th></tr></thead><tbody>
                {[...new Set(habit.boxes.map((b) => b.match))].map((m) => { const b = habit.boxes.filter((x) => x.match === m); return <tr key={m}><td>{m}</td><td>{b[0]!.date && day(b[0]!.date)}</td><td>{b[0]!.opponent}</td><td>{b.filter((x) => x.hit).length}</td><td>{b.length}</td></tr> })}
              </tbody></table>
            </details>
          </div>
        </div>
      )}
    </Shell>
  )
}
