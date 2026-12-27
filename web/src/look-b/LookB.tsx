import type { Seat, View } from '@duck/contracts'
import { lazy, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { madeUp } from '../content.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { SEATS, roundEnds } from '../local/room.ts'
import { useRoom } from '../local/useRoom.ts'
import { ABILITIES } from '../routes/Solo.tsx'
import { GOALS } from '../ui/words.ts'
import { Bar } from './Bar.tsx'
import { Foot } from './Foot.tsx'
import { Title } from './Title.tsx'
import { Words } from './Words.tsx'
import { FIRST_WORDS, firstLook } from './example.ts'
import './look-b.css'

// The reveal comes down as soon as the first screen is up, so it is ready long before anybody has drawn.
const getAnswer = () => import('./Answer.tsx')
const Answer = lazy(() => getAnswer().then((m) => ({ default: m.Answer })))
// Nobody needs the contact sheet to play, so it stays out of the first download.
const People = lazy(() => import('./People.tsx').then((m) => ({ default: m.People })))

type Drawing = Extract<View, { phase: 'drawing' }>
type Writing = Extract<View, { phase: 'writing' }>

/** The whole loop on one route: say it, draw it five times, see it, change the words. */
export function LookB() {
  const [params, setParams] = useSearchParams()
  const step = params.get('step') ?? ''
  const go = (next: string) => setParams(next ? { step: next } : {})
  const { room, view, send, restart } = useRoom(madeUp)
  const [text, setText] = useState(FIRST_WORDS)
  const [fault, setFault] = useState<string | null>(null)
  const example = useMemo(firstLook, [])
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => { getAnswer().catch(() => { /* the reveal asks again when it opens */ }) }, [])

  const coach = view('coach')
  const roundId = room.now.id
  const seat = SEATS.find((s) => !room.now.answers.some((a) => a.seat === s))
  const own = coach.phase === 'revealed' ? coach.now : null
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    scrollTo({ top: 0 })
    top.current?.focus({ preventScroll: true })
  }, [step, seat])

  const tell = async (...args: Parameters<typeof send>) => { const why = await send(...args); setFault(why); return !why }
  const seal = async () => { if (await tell('coach', { type: 'seal', roundId, wording: text, goals: [GOALS[0]!.goal] })) go('draw') }
  const lock = async (from: Seat, draft: Parameters<Parameters<typeof DrawPad>[0]['onLock']>[0]) => {
    if (await tell(from, { type: 'lock', roundId, draft }) && from === SEATS[SEATS.length - 1] && await tell('coach', { type: 'reveal', roundId }, true)) go('reveal')
  }
  const change = async () => { if (!own || await tell('coach', { type: 'next', roundId })) go('words') }

  // Coming back to the first screen starts a fresh round, so its button always works on the first press.
  // It watches the step, never the round: sealing changes the round a moment before the step moves on.
  const before = useRef(step)
  useEffect(() => {
    const back = step === '' && before.current !== ''
    before.current = step
    if (back) { restart(); setText(FIRST_WORDS); setFault(null) }
  }, [step, restart])

  const writing = coach.phase === 'writing' ? coach as Writing : null
  const round = coach.phase === 'coach-waiting' && seat ? (view(seat) as Drawing).round : null
  const scene = writing?.scene ?? example.scene
  const notes = writing?.notes ?? example.notes

  let page
  if (step === 'people') page = <People />
  else if (step === 'reveal' && own) page = <Answer key={own.id} shown={own} onNext={change} fault={fault} />
  else if (step === 'draw' && round) page = (
    <div className="lb lb-sun">
      <Bar loops={false} />
      <main className="lb-draw">
        <div className="card">
          <DrawPad key={`${roundId}-${seat}`} world={madeUp.world} round={round} seat={seat!} places={madeUp.places[round.scene.id]!} roundEndsAt={roundEnds(room.now.record)} abilities={ABILITIES} fault={fault} onLock={(draft) => lock(seat!, draft)}>
            <Title cap="40px" lines={[`Seat ${seat} of 5`]} />
            <p className="lb-sentence">"{round.wording}"</p>
            <p className="lb-note">{round.notes.text} <b>All five are you.</b></p>
          </DrawPad>
        </div>
      </main>
      <Foot />
    </div>
  )
  else if (step === 'words' && writing) page = <Words key="words" tone="sky" title={['Change', 'the', 'words.']} pose="rewrites" scene={scene} notes={notes} text={text} onText={setText} action="Draw it again" onGo={seal} fault={fault} />
  // A link to the reveal, or a reload of it, finds no answers. Then the page says so and offers the first step.
  else if (step === 'reveal') page = <Words key="nobody" tone="sky" title={['Nobody has', 'answered', 'yet.']} pose="says" scene={scene} notes={notes} text={round?.wording ?? FIRST_WORDS} action="Draw what you would do" fault={fault} onGo={() => (round ? go('draw') : void seal())} />
  else page = <Words key="first" tone="sun" opens title={['Same words.', 'Five', 'ways.']} pose="says" scene={scene} notes={notes} text={FIRST_WORDS} action="Draw what you would do" fault={fault}
    onGo={seal} />

  return <div ref={top} tabIndex={-1} className="outline-none">{page}</div>
}
