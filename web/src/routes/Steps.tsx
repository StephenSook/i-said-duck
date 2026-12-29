import { attack, ourTurret, perspective } from '../us.ts'
import type { Draft, Seat, View } from '@duck/contracts'
import { lazy, Suspense, useEffect } from 'react'
import { Why } from '../draw/Why.tsx'
import { DrawPad } from '../draw/DrawPad.tsx'
import { ABILITIES } from '../ground.ts'
import { SEATS, viewFor, type apply, type Room } from '../local/room.ts'
import { matchingRecordings, recordingFor, runLabel } from '../local/recorded.ts'
import type { Side, Step, StepLink } from '../local/useSteps.ts'
import { Seats } from '../ui/Seats.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { later } from '../ui/later.tsx'
import { day, readable } from '../ui/words.ts'

export const replay = () => import('../local/replay.ts')
export async function sharedStep(room: Room, link: StepLink): Promise<Step> {
  if (link.step === 'draw' && !link.prior) return { room, side: '' }
  return (await replay()).sharedStep(room, link)
}

export { sealHash, secret } from '../local/seal.ts'
export { apply, viewFor } from '../local/room.ts'
export { afterLock, recordingFor } from '../local/recorded.ts'

// Only a fresh result goes into the sentence list. Back and reload must not restore a deleted one.
const fresh = new WeakSet<Room>()
export const rememberResult = (room: Room) => fresh.add(room)
const takeResult = (room: Room) => fresh.delete(room)

const After = later(() => import('./After.tsx').then(m => m.After), props => props.saved)
export const rest = After.first

// The drawings share one large file. Reserve their space without holding up the pad.
const figures = () => import('../art/Figures.tsx')
const Head = lazy(() => figures().then(m => ({ default: m.Head }), () => ({ default: () => <span className="head" /> })))
const Five = lazy(() => figures().then(m => ({ default: m.Five }), () => ({ default: () => <></> })))

type Of<P extends View['phase']> = Extract<View, { phase: P }>
type Tell = (role: Parameters<typeof apply>[1], msg: Parameters<typeof apply>[2]) => unknown

export type StepProps = {
  together?: boolean
  onRead: (room: Room) => void
  chooseRecording: (id: string) => void
  room: Room; mine?: Draft | null; waiting?: boolean; side: Side; seat: Seat | null; coach: View; fault: string | null; saved: boolean; tell: Tell; show: (page: Side) => void; restart: (habitId?: string) => void
}

// The phone apps check the words on these buttons against this file.
export function resultActions({ now, before }: Of<'revealed'>, { room, show, tell, fault }: StepProps,
  full: boolean, lastAction: typeof import('../ui/CoachForms.tsx').lastAction) {
  const source = room.recordings?.[now.id]
  const last = lastAction(now, !!source)
  const next = () => tell('coach', { type: 'next', roundId: now.id })
  const action = <>
    {fault && <p className="fault m-0" role="alert">{fault}</p>}
    {before
      ? <button type="button" className="button main-button" onClick={() => show('compare')}>Put both side by side</button>
      : !full && <button type="button" className="button main-button" onClick={next}>Change the words</button>}
  </>
  const compare = <>
    {full && <p className="m-0 self-center">That was the last round.</p>}
    <button type="button" className="button" onClick={() => show('last')}>{last}</button>
    {!full && <button type="button" className="toggle" onClick={next}>Change the words again</button>}
  </>
  return { action, compare, last }
}

export function Steps(props: StepProps) {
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
    if (alone && !seat) {
      const last = room.now.answers.at(-1)!.seat
      return <Shell context={context} tone="sun" title="Your last arrow">
        <div className="card grid gap-4 result-options">
          <b>Seat {last}</b>
          <Why round={coach.round} busy={!!waiting} onSay={reason => tell(last, { type: 'reason', roundId, reason })} />
          {fault && <p className="fault m-0" role="alert">{fault}</p>}
          <button type="button" className="toggle justify-self-start" onClick={reveal}>Skip</button>
        </div>
      </Shell>
    }
    const me = seat ? viewFor(seat, room) as Of<'drawing'> : null
    return (
      <Shell madeUpRound={madeUpRound} context={context} tone="sun" title={run ? 'Your arrow' : me ? `Seat ${seat}` : 'Ready'} loops={!me}>
        {!saved && <p className="fault mt-0 mb-3" role="status">Not saved. If this page closes, your arrows are gone.</p>}
        {me ? (
          <div className={together ? 'grid items-start gap-4 lg:grid-cols-2' : 'contents'}>
            {together && <section className="card grid gap-3" aria-label="Coach screen" data-viewer="coach">
              <h2 className="m-0 text-2xl font-black">Coach</h2>
              <p className="typed m-0 text-xl font-black">"{coach.round.wording}"</p>
              {!run && <p className="m-0">All five are you.</p>}
            </section>}
            <section className="card" aria-label={together ? 'Phone' : undefined} data-viewer={together ? 'phone' : undefined}>
              {together && <b>Phone</b>}
              <DrawPad key={`${roundId}-${seat}`} slot={`duck-draft-alone-${me.round.sealHash}-${seat}`} world={world} round={me.round} seat={seat!} places={places[me.round.scene.id]!.toSorted((a, b) => a.name.localeCompare(b.name))}
                roundEndsAt={me.round.roundEndsAt} abilities={ABILITIES} button={waiting ? 'One moment' : undefined} busy={waiting} fault={fault} onLock={(draft) => tell(seat!, { type: 'lock', roundId, draft })}>
                <div className="seat-head"><Suspense fallback={<span className="head" />}><Head seat={seat!} /></Suspense><Title lines={[run ? 'Your arrow' : `Seat ${seat} of 5`]} size="md" /></div>
                {run ? <b>{runLabel(run)}</b> : <Seats locked={room.now.answers.map((a) => a.seat)} you={seat} />}
                {run && matches.length > 1 && <label className="grid min-w-0 gap-1">Recording
                  <select aria-label="Choose a recording" className="pick min-w-0" disabled={waiting} value={run.id} onChange={e => chooseRecording(e.target.value)}>
                    {matches.map((r, i) => <option key={r.id} value={r.id}>{i + 1}. {r.group} {day(r.recordedOn)}</option>)}
                  </select>
                </label>}
                <p className="typed m-0 text-2xl leading-tight font-black">"{me.round.wording}"</p>
                <p className="m-0 text-base">{readable(me.round.notes.text)} {!together && !context && alone && <b>All five are you.</b>}</p>
              </DrawPad>
              {run && <button type="button" className="toggle mt-3" disabled={waiting} onClick={reveal}>Skip drawing, show the five</button>}
              {alone && room.now.answers.length > 0 && <button type="button" className="toggle mt-3" onClick={reveal}>Show it with {room.now.answers.length} of 5</button>}
            </section>
          </div>
        ) : (
          <div className="ready">
            <Title lines={['Five arrows', 'locked']} size="xl" stack />
            <Seats locked={SEATS} you={null} />
            <p className="m-0 text-xl">Same sentence, five seats. Now see them together.</p>
            <button type="button" className="button justify-self-start" onClick={reveal}>Show all five</button>
            <Suspense fallback={null}><Five doing="draws" /></Suspense>
          </div>
        )}
        {startOver}
      </Shell>
    )
  }
  return <Suspense fallback={<p className="card" role="status">One moment</p>}>
    <After.Page {...props} takeResult={takeResult} resultActions={resultActions} context={context} startOver={startOver} />
  </Suspense>
}
