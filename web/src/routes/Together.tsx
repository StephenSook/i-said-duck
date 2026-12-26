import type { Reason, Role, Seat, View } from '@duck/contracts'
import { useId, useState } from 'react'
import { madeUp } from '../content.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { SEATS, roundEnds, words } from '../local/room.ts'
import { useRoom } from '../local/useRoom.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { Picture } from '../reveal/Reveal.tsx'
import { countPlans, goalLine, spotLine } from '../reveal/say.ts'
import { Shell } from '../ui/Shell.tsx'
import { GOALS, habitLine } from '../ui/words.ts'
import { ABILITIES } from './Solo.tsx'

type Of<P extends View['phase']> = Extract<View, { phase: P }>
type Send = ReturnType<typeof useRoom>['send']

/** The coach, one phone and the big screen, side by side, sharing one room inside this browser. */
export function Together() {
  const { room, view, send, restart } = useRoom(madeUp)
  const [seat, setSeat] = useState<Seat>(1)
  const ends = roundEnds(room.now.record)
  return (
    <Shell tone="sky" title="Together">
      <h1 className="title title-lg">Try it together</h1>
      <p className="mt-0 max-w-[65ch]">Pass one laptop around. Six screens share one room inside this browser. Nobody sees another arrow until the coach shows them all.</p>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="card grid gap-4" aria-label="Coach screen"><h2 className="m-0 text-2xl font-black">Coach</h2>
          <CoachPanel key={room.now.id} view={view('coach')} send={send} onRestart={() => restart()} />
        </section>
        <section className="card grid gap-4" aria-label={`Phone, seat ${seat}`}>
          <div className="flex flex-wrap items-center gap-2"><h2 className="m-0 mr-2 text-2xl font-black">Phone</h2>
            {SEATS.map((s) => <button key={s} type="button" className="word min-w-11" aria-pressed={s === seat} aria-label={`Seat ${s}`} onClick={() => setSeat(s)}>{s}</button>)}
          </div>
          <PhonePanel key={`${room.now.id}-${seat}`} view={view(seat)} seat={seat} send={send} ends={ends} />
        </section>
        <section className="card grid gap-4 lg:col-span-2" aria-label="Big screen"><h2 className="m-0 text-2xl font-black">Big screen</h2><ScreenPanel view={view('screen')} /></section>
      </div>
    </Shell>
  )
}

function CoachPanel({ view, send, onRestart }: { view: View; send: Send; onRestart: () => void }) {
  const id = useId()
  const [text, setText] = useState('')
  const [picked, setPicked] = useState([0])
  const [fault, setFault] = useState<string | null>(null)
  const tell = async (...args: Parameters<Send>) => setFault(await send(...args))
  const problem = fault && <p className="fault m-0" role="alert">{fault}</p>
  if (view.phase === 'writing') return (
    <>
      <MapView world={madeUp.world} scene={view.scene} label={view.notes.text} showNames={false}><Spot points={view.notes.spot} word="They set up here" /></MapView>
      <p className="m-0">{view.notes.text}</p>
      <label className="grid gap-1" htmlFor={id}><b>One sentence for tomorrow</b><textarea id={id} className="field" rows={2} maxLength={200} value={text} placeholder="Say who. Say when. Say what to do if it changes." onChange={(e) => setText(e.target.value)} /></label>
      <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="mb-1 p-0 font-black">Answers you would be happy with</legend>
        {GOALS.map((g, i) => <label key={g.say} className="choice"><input type="checkbox" checked={picked.includes(i)} onChange={() => setPicked((old) => (old.includes(i) ? old.filter((x) => x !== i) : [...old, i]))} />{g.say}</label>)}
      </fieldset>
      {problem}
      <button type="button" className="button" onClick={() => tell('coach', { type: 'seal', roundId: view.roundId, wording: text, goals: picked.map((i) => GOALS[i]!.goal) })}>Lock the words and send them</button>
    </>
  )
  if (view.phase === 'coach-waiting') return (
    <>
      <p className="m-0 text-xl font-extrabold">"{view.round.wording}"</p>
      <p className="m-0" role="status"><b>{view.lockedCount} of 5 locked.</b> {view.reasonCount} said why.</p>
      <p className="m-0 text-base">Your good answers were locked before anyone drew.</p>
      {problem}
      <button type="button" className="button" disabled={view.lockedCount === 0} onClick={() => tell('coach', { type: 'reveal', roundId: view.round.id }, view.lockedCount < 5)}>{view.lockedCount < 5 ? `Show it with ${view.lockedCount} of 5` : 'Show all five'}</button>
    </>
  )
  if (view.phase === 'revealed') return (
    <>
      <p className="m-0 text-xl font-extrabold">{countPlans(view.now.reading)} {spotLine(view.now)}</p>
      <p className="m-0">{goalLine(view.now)}</p>
      <p className="m-0">{habitLine(view.now.habit)}</p>
      {problem}
      <div className="flex flex-wrap gap-2"><button type="button" className="button" onClick={() => tell('coach', { type: 'next', roundId: view.now.id })}>Change the words</button><button type="button" className="button quiet" onClick={onRestart}>Start over</button></div>
    </>
  )
  return null
}

function PhonePanel({ view, seat, send, ends }: { view: View; seat: Seat; send: Send; ends: number }) {
  const [fault, setFault] = useState<string | null>(null)
  if (view.phase === 'waiting-for-coach') return <p className="m-0">Waiting for the coach's words.</p>
  if (view.phase === 'revealed') return <p className="m-0 text-xl font-extrabold">Look at the big screen.</p>
  if (view.phase !== 'drawing') return null
  if (!view.mine) return (
    <>
      <p className="m-0 text-xl font-extrabold">"{view.round.wording}"</p>
      <DrawPad world={madeUp.world} round={view.round} seat={seat} places={madeUp.places[view.round.scene.id]!} roundEndsAt={ends} abilities={ABILITIES} fault={fault}
        onLock={async (draft) => setFault(await send(seat, { type: 'lock', roundId: view.round.id, draft }))} />
    </>
  )
  return <Why view={view} seat={seat} send={send} />
}

function Why({ view, seat, send }: { view: Of<'drawing'>; seat: Role; send: Send }) {
  const [word, setWord] = useState('')
  const say = (basis: Reason['basis']) => send(seat, { type: 'reason', roundId: view.round.id, reason: { word, basis } })
  if (view.myReason) return <p className="m-0 text-xl font-extrabold">Locked in. Waiting for the others.</p>
  return (
    <>
      <p className="m-0 text-xl font-extrabold">Locked in. Which word did you act on?</p>
      <div className="flex flex-wrap gap-2">{view.round.wording.split(/\s+/).map((w, i) => { const plain = words(w)[0] ?? ''; return plain && <button key={i} type="button" className="word" aria-pressed={word === plain} onClick={() => setWord(plain)}>{w}</button> })}</div>
      <div className="flex flex-wrap gap-2"><button type="button" className="button" disabled={!word} onClick={() => say('took-it-this-way')}>I took it this way</button><button type="button" className="button" disabled={!word} onClick={() => say('chose-it')}>I chose this</button></div>
    </>
  )
}

export function ScreenPanel({ view }: { view: View }) {
  if (view.phase === 'waiting-for-coach') return <p className="m-0 text-2xl font-extrabold">Waiting for the coach's words.</p>
  if (view.phase === 'drawing') return (
    <div className="grid gap-4 lg:grid-cols-2">
      <MapView world={madeUp.world} scene={view.round.scene} label={view.round.notes.text} showNames={false}><Spot points={view.round.notes.spot} word="They set up here" /></MapView>
      <div><p className="m-0 text-3xl leading-tight font-black">"{view.round.wording}"</p><p>Waiting for the others.</p></div>
    </div>
  )
  if (view.phase === 'revealed') return (
    <div className="grid gap-4 lg:grid-cols-2"><Picture world={madeUp.world} shown={view.now} /><div><p className="title title-lg" style={{ '--lines': 2 } as React.CSSProperties}>{countPlans(view.now.reading)}</p><p className="m-0 text-2xl font-extrabold">{spotLine(view.now)}</p></div></div>
  )
  return null
}
