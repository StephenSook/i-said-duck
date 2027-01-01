import { describe } from '../map/describe.ts'
import type { Shown } from '@duck/contracts'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { approval, type Content, type PracticeRecord } from '../content.ts'
import { practice as practiceContent } from '../local/courtyard.ts'
import { keep, kept } from '../local/keep.ts'
import { SEATS } from '../local/room.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { after, before, world } from '../story/example.ts'
import { introduce } from '../ui/focus.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { useStill } from '../ui/motion.ts'
import { about, nice } from '../ui/words.ts'
import { practice } from './practice.ts'
import { TableView } from './TableView.tsx'
import './practice.css'

export default function Practice() {
  const [query] = useSearchParams()
  const id = query.get('habit')
  if (id === null && query.has('example')) return <Example again={query.get('example') === 'again'} />
  const content = practiceContent(id)
  const record = content.scenes.find(s => id === null || s.habitId === id)
  if (!record) return <Shell tone="sky" title="Table view">
    <Title lines={['Table view']} size="md" />
    <p>No 3D round for this habit.</p>
    <Link className="inline-flex min-h-12 items-center underline" to="/habits">Back to the habit map</Link>
  </Shell>
  return <PracticeRound key={record.scene.id} content={content} record={record} offerExample={id === null} />
}

function Example({ again }: { again: boolean }) {
  const navigate = useNavigate()
  const shown = again ? after : before
  const [at, setAt] = useState(shown.entryAt)
  const still = useStill()
  return <Shell tone="sky" title="Table view">
    <div className="practice mx-auto w-full max-w-5xl" data-made-up={world.madeUp}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="sentence" aria-live="polite">{shown.wording}</h1>
        <span className="tag">Example. Made-up answers.</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button className="toggle" aria-pressed={!again} onClick={() => { if (again) void navigate('/table?example') }}>First try</button>
        <button className="toggle" aria-pressed={again} onClick={() => { if (!again) void navigate('/table?example=again') }}>Said again</button>
        <button className="button quiet ml-auto" onClick={() => void navigate('/table')}>Plan your own</button>
      </div>
      <TableView key={shown.id} world={world} shown={shown} at={at} onAt={setAt} still={still} />
    </div>
  </Shell>
}

function PracticeRound({ content, record, offerExample }: { content: Content; record: PracticeRecord; offerExample: boolean }) {
  const { world } = content
  const habit = content.habits.find(h => h.id === record.habitId)!
  const places = content.places[record.scene.id]!
  const [shown, setShown] = useState<Shown>()
  const slot = (world.madeUp ? 'duck-table-' : 'duck-table-match-') + record.scene.id
  const times = Array.from({ length: record.entryAt + 1 }, (_, i) => String(i))
  const [{ choices, warning }, setChoices] = useState(() => {
    const old = kept<Record<string, string> | false>(slot, false) ?? {}
    const choices: Record<string, string> = {}
    const warning = 'Some choices could not be read.'
    if (!old || typeof old !== 'object' || Array.isArray(old)) return { choices, warning }
    let damaged = false
    for (const n of SEATS) {
      const place = old['place' + n]
      const time = old['leave' + n]
      if (place !== undefined) {
        if (place === 'Stay here' || places.some(p => p.name === place)) choices['place' + n] = place
        else damaged = true
      }
      if (time !== undefined && times.includes(time)) choices['leave' + n] = time
      else if (time !== undefined) damaged = true
    }
    return { choices, warning: damaged ? warning : '' }
  })
  const [at, setAt] = useState(0)
  const still = useStill()
  function choose({ currentTarget: { name, value } }: React.ChangeEvent<HTMLSelectElement>) {
    const next = { ...choices, [name]: value }
    setChoices({ choices: next, warning: keep(slot, next) ? '' : 'Not saved. Keep this page open to keep your choices.' })
  }
  const change = () => {
    setShown(undefined)
    introduce(document.querySelector('main')!)
  }
  return <Shell tone="sky" title="Table view">
    <div className="practice mx-auto w-full max-w-5xl" onKeyDown={e => { if (shown && e.key === 'Escape') change() }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Title lines={['Table view']} size="md" />
        <p className="tag m-0">{world.madeUp ? 'Made-up round. All five are you.' : 'All five are you.'}</p>
      </div>
      <p className="mb-3 font-bold">{habit.team}, {nice(habit.map)}, {nice(habit.ability)}</p>
      <p className="mb-3 text-base">{approval(record)}</p>
      {warning && <p className="fault" role="alert">{warning}</p>}
      <form className={shown ? 'hidden' : 'card'} onSubmit={e => {
        e.preventDefault()
        const round = practice(new FormData(e.currentTarget), content, record)
        setAt(round.entryAt + round.reading.uncoveredFor / 2)
        setShown(round)
        introduce(document.querySelector('main')!)
        window.scrollTo(0, 0)
      }}>
        <p className="mb-4 text-2xl font-black">Cover the spot before we go in at {about(record.scene)}{record.entryAt} s.
          {offerExample && <> <Link className="inline-flex min-h-12 items-center text-base underline" to="/table?example">See an example</Link></>}
        </p>
        <div className="grid items-start gap-4 md:grid-cols-[1.4fr_1fr]">
          <MapView world={world} scene={record.scene} label={describe(world, record.scene, record.spot)} clear={record.spot}>
            <Spot points={record.spot} word="The spot" />
          </MapView>
          <div className="destinations grid grid-cols-[auto_1fr_auto] items-center gap-2">
            <b>Seat</b><div className="destination-labels"><b>Destination</b><b>Leave at</b></div>
            {SEATS.map(n => <div className="contents" key={n}>
              <b>{n}</b>
              <select className="pick min-w-0" name={'place' + n} aria-label={'Seat ' + n + ' destination'} required
                value={choices['place' + n] ?? ''} onChange={choose}>
                <option value="" disabled>Choose</option>
                {places.map(p => <option key={p.name}>{p.name}</option>)}
                <option>Stay here</option>
              </select>
              {choices['place' + n] === 'Stay here' ? <span>Stays</span> : <select className="pick" name={'leave' + n} aria-label={'Seat ' + n + ' leave at'}
                value={choices['leave' + n] ?? '0'} onChange={choose}>
                {times.map(time => <option value={time} key={time}>{time} s</option>)}
              </select>}
            </div>)}
            <button className="button col-span-full mt-2">Open table</button>
          </div>
        </div>
      </form>
      {shown && <>
        <button className="button quiet" onClick={change}>Change paths</button>
        <TableView world={world} shown={shown} at={at} onAt={setAt} still={still} mine={1} />
      </>}
    </div>
  </Shell>
}
