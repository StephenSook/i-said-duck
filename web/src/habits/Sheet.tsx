import type { Habit } from '@duck/contracts'
import { useEffect, useRef, useState } from 'react'
import { MapView } from '../map/MapView.tsx'
import { middle } from './cluster.ts'
import { strongest, type Look } from './count.ts'
import type { HabitData } from './join.ts'
import { ourLine, ourNow, smallSample } from './own.ts'
import { holds, nice, period, rate, sentence, totalPeriod, watchLines } from './say.ts'
import './sheet.css'

function summary(h: Habit, data: HabitData) {
  return {
    title: sentence(h, data),
    agent: `${nice(h.side)} • ${nice(h.agent)}`,
    first: `First: ${rate(h.early)}, ${period(h, 'early')}.`,
    later: `Later: ${rate(h.later)}, ${period(h, 'later')}.`,
    others: `Other teams: ${rate(h.others)}, ${totalPeriod(h.others, h.map, data)}.`,
  }
}

const heading = (look: Pick<Look, 'team' | 'map'>, data: HabitData) =>
  [look.team, nice(look.map), data.madeUp && 'Made-up season'].filter(Boolean).join(' • ')

const proof = (origin: string, params: URLSearchParams) => new URL('/habits?' + params, origin).href

/** A habit that can be guessed keeps its answer out of both the text and the link. */
export function habitText(h: Habit, data: HabitData, open = true, origin = globalThis.location?.origin) {
  const { later, ...words } = summary(h, data)
  const params = new URLSearchParams({ habit: h.id })
  if (open) params.set('later', '1')
  return [heading(h, data), ...Object.values(words), ...(open ? [later, holds(h).word, ...watchLines(h)] : []),
    origin && proof(origin, params)].filter(Boolean).join('\n')
}

export const ourQuestion = 'What will we change?'

export function ourText(h: Habit, data: HabitData) {
  const words = summary(h, data)
  const counts = smallSample(h)
    ? ['Too few rounds to say.', words.title, words.first, words.later]
    : [ourLine(h, data), period(h, 'early') + '.', ourNow(h)]
  return [heading(h, data), words.agent, ...counts, words.others, ourQuestion, '__________'].join('\n')
}

export function Copy({ label, text }: { label: string; text: () => string }) {
  const [result, setResult] = useState('')
  const copy = async () => {
    const words = text()
    try {
      await navigator.clipboard.writeText(words)
      setResult('Copied')
    } catch {
      setResult(words)
    }
  }
  return <>
    <button type="button" className="toggle" onClick={copy}>{label}</button>
    <span role="status">{result === 'Copied' && result}</span>
    {result && result !== 'Copied' && <label className="grid w-full">Select and copy this text
      <textarea className="field" rows={5} readOnly value={result} onFocus={e => e.currentTarget.select()} />
    </label>}
  </>
}

export function Sheet({ look, data, close }: { look: Look; data: HabitData; close: () => void }) {
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => { sheet.current?.focus(); scrollTo({ top: 0 }) }, [])
  const list = strongest(data.habits.filter(h => h.team === look.team && h.map === look.map && h.early.rounds && h.later.rounds))
  const current = list.filter(h => h.state === 'alive').slice(0, 3)
  const gone = list.filter(h => h.state === 'dead')
  const world = data.worlds[look.map]
  const name = heading(look, data)
  const empty = 'No habits to list for this opponent and map.'
  const stop = 'Stop planning for these'
  const check = 'Who checks it:'
  // The rule in docs/METHOD.md: the early rate is at least twice the other teams' rate.
  const rule = 'Only what they do at least twice as often as other teams.'
  const text = () => [name, ...current.flatMap(h => [...Object.values(summary(h, data)), check + ' __________']),
    ...(gone.length ? [stop, ...gone.flatMap(h => {
      const w = summary(h, data)
      return [w.title, w.agent, w.first, w.later]
    })] : []), !current.length && !gone.length ? empty : rule,
    proof(location.origin, new URLSearchParams({ team: look.team, map: look.map, sheet: '1' }))].join('\n')

  return (
    <section className="card hb-plan" ref={sheet} tabIndex={-1} aria-label="Opponent sheet" onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" className="toggle" onClick={close}>Back to map</button>
        <button type="button" className="button" onClick={() => window.print()}>Print</button>
        <Copy label="Copy" text={text} />
      </div>
      <h1 className="hb-title">{look.team} • {nice(look.map)}</h1>
      {data.madeUp && <span className="tag justify-self-start">Made-up season</span>}
      <p className="m-0">{!current.length && !gone.length ? empty : rule}</p>
      {current.map(h => {
        const w = summary(h, data)
        const at = middle(h.spot)
        return <article key={h.id}>
          {world && <MapView world={world} showNames={false} label={w.title}>
            <circle cx={at.x} cy={at.y} r={world.size.w / 24} stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="currentColor" />
          </MapView>}
          <div>
            <h2>{w.title}</h2>
            <b>{w.agent}</b>
            <p>{w.first}</p><p>{w.later}</p><p>{w.others}</p>
            <p className="hb-check">{check}</p>
          </div>
        </article>
      })}
      {!!gone.length && <h2>{stop}</h2>}
      {gone.map(h => {
        const w = summary(h, data)
        return <div key={h.id}>
          <b>{w.title} {w.agent}</b>
          <div className="hb-was">
            <span>First: <s>{rate(h.early)}</s>, {period(h, 'early')}.</span>
            <span>{w.later}</span>
          </div>
        </div>
      })}
    </section>
  )
}
