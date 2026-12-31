import { attack, ourTurret, perspective } from '../us.ts'
import type { Draft, Seat, View } from '@duck/contracts'
import { lazy, Suspense, useContext, useEffect } from 'react'
import { Why } from '../draw/Why.tsx'
import { DrawPad } from '../draw/DrawPad.tsx'
import { ABILITIES } from '../local/setup.ts'
import { SEATS, viewFor, apply, type Room } from '../local/room.ts'
import { sealHash, secret } from '../local/fingerprint.ts'
import { afterLock, matchingRecordings, recordingFor, runLabel } from '../local/recorded.ts'
import type { Side, Step, StepLink, useSteps } from '../local/useSteps.ts'
import { ExampleAnswers } from '../ui/SourceTag.tsx'
import { Seats } from '../ui/Seats.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { later } from '../ui/later.tsx'
import { day, readable } from '../ui/words.ts'

const replay = () => import('../local/replay.ts')
const DrawingVoice = lazy(() => import('../reveal/CoachVoice.tsx').catch(() => ({ default: () => <></> })))
async function sharedStep(room: Room, link: StepLink): Promise<Step> {
  if (link.step === 'draw' && !link.prior) return { room, side: '' }
  return (await replay()).sharedStep(room, link)
}

export { viewFor, recordingFor }

// Warm only the result map once drawing starts. Recordings wait for a press.
export const warmMap = () => import('../reveal/Picture.tsx').catch(() => { /* The reveal retries. */ })

// Only a fresh result goes into the sentence list. Back and reload must not restore a deleted one.
const fresh = new WeakSet<Room>()
const rememberResult = (room: Room) => fresh.add(room)
export const takeResult = (room: Room) => fresh.delete(room)

// Applying a move is needed only once the drawing pad is here.
export async function advance(role: Parameters<typeof apply>[1], msg: Parameters<typeof apply>[2], session: {
  step: Step; link: StepLink | null; go: ReturnType<typeof useSteps>['go']; entry: () => string
  setWaiting: (waiting: boolean) => void; setFault: (message: string) => void; failed: string
}) {
  const { step, link, go, entry, setWaiting, setFault, failed } = session
  const { room } = step
  const recording = recordingFor(room)
  if (recording && (msg.type === 'lock' || msg.type === 'reveal')) {
    // The visitor's arrow never enters this room, but it must be one that the room would take.
    const tried = msg.type === 'lock' ? apply(room, role, msg, { now: Date.now() }) : null
    if (tried && 'refused' in tried) {
      return setFault(`${tried.refused.why} ${tried.refused.fix}`)
    }
    const from = entry()
    setWaiting(true)
    try {
      const { recordedRoom } = await replay()
      const result = await recordedRoom(room, recording)
      if (entry() === from) {
        rememberResult(result)
        go({ room: result, side: '', mine: msg.type === 'lock' ? msg.draft : null })
      }
    } catch {
      if (entry() === from) setFault('The recording did not load. Try again.')
    } finally {
      setWaiting(false)
    }
    return
  }
  const from = entry()
  const salt = msg.type === 'seal' ? secret() : ''
  const hash = msg.type === 'seal' ? await sealHash(room.id, room.now.id, msg.wording.trim(), msg.goals, salt) : ''
  const next = apply(room, role, msg, { now: Date.now(), salt, hash })
  if (msg.type === 'seal' && link && 'room' in next) {
    const shared = await sharedStep(next.room, link).catch(() => null)
    if (entry() !== from) return
    if (!shared) return setFault(failed)
    go(shared, 'replace')
    return
  }
  if ('refused' in next) return setFault(`${next.refused.why} ${next.refused.fix}`)
  // Replace the question with the reveal so Back still returns to the last pad.
  const result = msg.type === 'reason' ? afterLock(next.room) : next.room
  if (result.phase === 'revealed') rememberResult(result)
  const replace = msg.type === 'lock'
    ? result.passing || result.now.answers.length < SEATS.length
    : !room.passing && room.phase === 'drawing' && room.now.answers.length === SEATS.length
  go({ room: result, side: '', mine: msg.type === 'finish' ? step.mine : undefined }, replace ? 'replace' : 'push')
}

const After = later(() => import('./After.tsx').then(m => m.After), props => props.saved)
export const rest = After.first

// The drawings share one large file. Reserve their space without holding up the pad.
const figures = () => import('../art/Figures.tsx')
const Head = lazy(() => figures().then(m => ({ default: m.Head }), () => ({ default: () => <span className="head" /> })))
const SeatPicker = lazy(() => import('../ui/SeatPicker.tsx').then(m => ({ default: m.SeatPicker }), () => ({ default: Seats })))
const Five = lazy(() => figures().then(m => ({ default: m.Five }), () => ({ default: () => <></> })))

type Of<P extends View['phase']> = Extract<View, { phase: P }>
type Tell = (role: Parameters<typeof apply>[1], msg: Parameters<typeof apply>[2]) => unknown

export type StepProps = {
  together?: boolean
  take?: (seat: Seat) => void
  onRead: (room: Room) => void
  chooseRecording: (id: string) => void
  room: Room; mine?: Draft | null; waiting?: boolean; side: Side; seat: Seat | null; coach: View; fault: string | null; saved: boolean; tell: Tell; show: (page: Side) => void; restart: (habitId?: string) => void
}

export function Steps(props: StepProps) {
  const example = useContext(ExampleAnswers)
  const { together, room, waiting, seat, coach, fault, saved, tell, restart, chooseRecording } = props
  const roundId = room.now.id
  const { world, places } = room.content
  const matches = matchingRecordings(room)
  const run = recordingFor(room, matches)
  const recorded = !!run
  useEffect(() => {
    if (coach.phase !== 'coach-waiting') return
    if (!After.here()) void rest().catch(() => { /* The result page retries. */ })
    if (recorded) void replay().catch(() => { /* Lock tries again. */ })
  }, [coach.phase, recorded])
  const source = room.recordings?.[roundId]
  const madeUpRound = world.madeUp && (!!run || !!room.recordings)
  const alone = !room.passing && !source && !run
  const context = room.habitId !== ourTurret ? '' : room.passing ? attack : perspective(alone, coach.phase === 'revealed' ? coach.now.answers.length : undefined)
  const reveal = () => tell('coach', { type: 'reveal', roundId })
  const startOver = together && <button type="button" className="toggle mt-4 self-start print:hidden" onClick={() => restart()}>Start over</button>

  if (coach.phase === 'coach-waiting') {
    const locked = room.now.answers.map(a => a.seat)
    const seats = <Seats locked={locked} you={seat} />
    if (alone && !seat) {
      const last = locked.at(-1)!
      return <Shell context={context} tone="sun" title="Your last arrow">
        <div className="card grid gap-4 result-options">
          <b>Seat {last}</b>
          <Why round={coach.round} busy={!!waiting} onSay={reason => tell(last, { type: 'reason', roundId, reason })} />
          {fault && <p className="fault m-0" role="alert">{fault}</p>}
          <button type="button" className="toggle justify-self-start" onClick={reveal}>Skip</button>
        </div>
      </Shell>
    }
    const round = seat ? (viewFor(seat, room) as Of<'drawing'>).round : null
    return (
      <Shell madeUpRound={madeUpRound} context={context} tone="sun" title={run ? 'Your arrow' : round ? `Seat ${seat}` : 'Ready'} loops={!round}>
        {!saved && <p className="fault mt-0 mb-3" role="status">Not saved. If this page closes, your arrows are gone.</p>}
        {round ? (
          <div className={together ? 'grid items-start gap-4 lg:grid-cols-2' : 'contents'}>
            {together && <section className="card grid gap-3" aria-label="Coach screen" data-viewer="coach">
              <h2 className="m-0 text-2xl font-black">Coach</h2>
              <p className="typed m-0 text-xl font-black">"{coach.round.wording}"</p>
              {!run && <p className="m-0">All five are you.</p>}
            </section>}
            <section className="card" aria-label={together ? 'Phone' : undefined} data-viewer={together ? 'phone' : undefined}>
              {together && <b>Phone</b>}
              <DrawPad key={`${roundId}-${seat}`} slot={example || room.passing ? undefined : `duck-draft-${world.madeUp ? 'alone' : 'match'}-${round.sealHash}-${seat}`} world={world} round={round} seat={seat!} places={places[round.scene.id]!.toSorted((a, b) => a.name.localeCompare(b.name))}
                roundEndsAt={round.roundEndsAt} abilities={ABILITIES} button={waiting ? 'One moment' : undefined} busy={waiting} fault={fault} onLock={(draft) => tell(seat!, { type: 'lock', roundId, draft })}>
                <div className="seat-head"><Suspense fallback={<span className="head" />}><Head seat={seat!} /></Suspense><Title lines={[run ? 'Your arrow' : `Seat ${seat} of 5`]} size="md" /></div>
                {run ? <b>{runLabel(run)}</b> : props.take ? <Suspense fallback={seats}><SeatPicker locked={locked} you={seat} take={props.take} /></Suspense> : seats}
                {run && matches.length > 1 && <label className="grid min-w-0 gap-1">Recording
                  <select aria-label="Choose a recording" className="pick min-w-0" disabled={waiting} value={run.id} onChange={e => chooseRecording(e.target.value)}>
                    {matches.map((r, i) => <option key={r.id} value={r.id}>{i + 1}. {r.group} {day(r.recordedOn)}</option>)}
                  </select>
                </label>}
                <p className="typed m-0 text-2xl leading-tight font-black">"{round.wording}"</p>
                {run && <Suspense><DrawingVoice run={run} /></Suspense>}
                <p className="m-0 text-base">{readable(round.notes.text)} {!example && !together && !context && alone && <b>All five are you.{seat === 1 && ' One arrow is enough to try it.'}</b>}</p>
              </DrawPad>
              {(run || (!source && locked.length > 0)) && <button type="button" className="toggle mt-3" disabled={waiting} onClick={reveal}>
                {run ? 'Skip drawing, show the five' : `Show it with ${locked.length} of 5`}
              </button>}
            </section>
          </div>
        ) : (
          <div className="ready">
            <Title lines={['Five arrows', 'locked']} size="xl" stack />
            <Seats locked={SEATS} you={null} />
            <p className="m-0 text-xl">Same sentence, five seats. Now see them together.</p>
            <button type="button" className="button justify-self-start" onClick={reveal}>Show all five</button>
            <Suspense fallback={<div className="five" />}><Five doing="draws" /></Suspense>
          </div>
        )}
        {startOver}
      </Shell>
    )
  }
  return <Suspense fallback={<p className="card" role="status">One moment</p>}>
    <After.Page {...props} context={context} startOver={startOver} />
  </Suspense>
}
