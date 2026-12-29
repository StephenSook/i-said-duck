import { attack, ourTurret, perspective } from '../us.ts'
import type { Draft, Seat, Shown, View } from '@duck/contracts'
import { Five, Head } from '../art/Figures.tsx'
import { Why } from '../draw/Why.tsx'
import { anotherHabit } from '../local/courtyard.ts'
import { oldSetup } from '../local/opening.ts'
import { shareable } from '../local/share.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { ABILITIES } from '../ground.ts'
import { MAX_ROUNDS, recordOf, scored, SEATS, viewFor, type apply, type ReadRound, type Room } from '../local/room.ts'
import { matchingRecordings, recordingFor, rewrites, runLabel } from '../local/recorded.ts'
import { countLine } from '../local/replay.ts'
import { Sentences } from '../local/Sentences.tsx'
import type { Side } from '../local/useSteps.ts'
import { FINISH, lastAction, LastLine } from '../ui/CoachForms.tsx'
import { Seats } from '../ui/Seats.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { later } from '../ui/later.tsx'
import { dates, day, GOALS, habitLine, readable, share } from '../ui/words.ts'

export { recordedRoom, sharedStep } from '../local/replay.ts'
export { restore } from '../local/pack.ts'
export { sealHash, secret } from '../local/seal.ts'
export { apply, readRound, viewFor } from '../local/room.ts'
export { afterLock, recordingFor } from '../local/recorded.ts'
import { rememberSentence } from '../local/library.ts'
export { reviseSentence } from '../local/library.ts'

export function rememberResult(room: Room) {
  const shown = room.shown.at(-1)!
  rememberSentence(room.id, scored(shown, room.recordings?.[shown.id]))
}

// Seat 1 needs none of these, and a slow phone should not wait for them. They come while the first seat draws.
const after = () => import('./After.tsx')
const parts = {
  CardView: later(() => after().then(m => m.CardView)),
  Compare: later(() => after().then(m => m.Compare)),
  CopyRound: later(() => after().then(m => m.CopyRound)),
  RecordedResult: later(() => after().then(m => m.RecordedResult)),
  Reveal: later(() => after().then(m => m.Reveal)),
  Reword: later(() => after().then(m => m.Reword)),
}
/** Ends when every later screen is here. When one does not come, that screen asks again itself. */
export const rest = Promise.allSettled(Object.values(parts).map(part => part.first()))
const [CardView, Compare, CopyRound, RecordedResult, Reveal, Reword] =
  [parts.CardView.Page, parts.Compare.Page, parts.CopyRound.Page, parts.RecordedResult.Page, parts.Reveal.Page, parts.Reword.Page]

type Of<P extends View['phase']> = Extract<View, { phase: P }>
type Tell = (role: Parameters<typeof apply>[1], msg: Parameters<typeof apply>[2]) => unknown

// Every count names its total. A line that grazes the spot could be read either way, so say nothing then.
export function oldPaths({ answers, reading }: Pick<Shown, 'answers' | 'reading'>) {
  if (!answers.length) return 'Nobody answered.'
  const paths = answers.filter(a => !a.hold)
  if (!paths.length) return 'Everyone who answered stayed put.'
  if (!reading.sure) return ''
  const around = paths.filter(a => reading.arrivals.some(r => r.seat === a.seat && r.at === null)).length
  if (paths.length === 1) return around ? 'The only path went around that spot.' : 'The only path went into that spot.'
  return `${around} of ${paths.length} paths went around that spot.`
}

/** Every step after the first page, for one person who plays the coach and all five seats. */
export function Steps({ together = false, room, mine, waiting, side, seat, coach, fault, saved, tell, show, restart, onRead, chooseRecording }: {
  together?: boolean
  onRead: ReadRound
  chooseRecording: (id: string) => void
  room: Room; mine?: Draft | null; waiting?: boolean; side: Side; seat: Seat | null; coach: View; fault: string | null; saved: boolean; tell: Tell; show: (page: Side) => void; restart: (habitId?: string) => void
}) {
  const roundId = room.now.id
  const shown = room.shown.at(-1)
  const { world, places } = room.content
  const matches = matchingRecordings(room)
  const run = recordingFor(room, matches)
  const source = room.recordings?.[roundId]
  const madeUpRound = world.madeUp && (!!run || !!room.recordings)
  const alone = !room.passing && !source && !run
  const context = room.habitId !== ourTurret ? '' : room.passing ? attack : perspective(alone, coach.phase === 'revealed' ? coach.now.answers.length : undefined)
  const reveal = () => tell('coach', { type: 'reveal', roundId })
  const startOver = together && <button type="button" className="toggle mt-4 self-start print:hidden" onClick={() => restart()}>Start over</button>

  if (coach.phase === 'writing' && shown) return (
    <Shell madeUpRound={madeUpRound} context={context} tone="sky" title="Change the words" loops>
      <Reword recorded={room.recordings?.[shown.id] ? rewrites(room).map(({ wording, sceneId }) => ({ wording, sceneId })) : undefined}
        world={world} slot={`duck-words-${room.id}-${shown.sealHash}`}
        old={scored(shown, room.recordings?.[shown.id])} rounds={room.shown.map(s => scored(s, room.recordings?.[s.id]))}
        fault={fault} busy={false} onGo={(wording, goals) => tell('coach', { type: 'seal', roundId, wording, goals })} />
    </Shell>
  )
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
                roundEndsAt={me.round.roundEndsAt} abilities={ABILITIES} busy={waiting} fault={fault} onLock={(draft) => tell(seat!, { type: 'lock', roundId, draft })}>
                <div className="seat-head"><Head seat={seat!} /><Title lines={[run ? 'Your arrow' : `Seat ${seat} of 5`]} size="md" /></div>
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
            <Five doing="draws" />
          </div>
        )}
        {startOver}
      </Shell>
    )
  }
  if (coach.phase === 'revealed') {
    const { now, before, control } = coach
    const full = room.shown.length >= MAX_ROUNDS || (recordOf(room).similarId === now.scene.id && !rewrites(room).length)
    const next = () => tell('coach', { type: 'next', roundId })
    const last = lastAction(now, !!source)
    if (side === 'last') return <Shell madeUpRound={madeUpRound} context={source ? runLabel(source) : context} tone="sky" title={last === FINISH ? FINISH : 'The last line'} loops><LastLine world={world} slot={`duck-line-${room.id}-${now.sealHash}`} shown={now} redo={room.redo} recorded={!!source} fault={fault} busy={false} onBack={() => show('')} onGo={(line) => tell('coach', { type: 'finish', roundId, ...line })} /></Shell>
    if (side === 'compare' && before) return (
      <Shell madeUpRound={madeUpRound} context={context} tone="sky" title="Side by side" loops>
        <Compare world={world} now={now} before={before} control={control} alone={!room.passing} recordings={room.recordings}>
          {full && <p className="m-0 self-center">That was the last round.</p>}
          <button type="button" className="button" onClick={() => show('last')}>{last}</button>
          {!full && <button type="button" className="toggle" onClick={next}>Change the words again</button>}
        </Compare>
      </Shell>
    )
    const action = <>
      {fault && <p className="fault m-0" role="alert">{fault}</p>}
      {before
        ? <button type="button" className="button main-button" onClick={() => show('compare')}>Put both side by side</button>
        : !full && <button type="button" className="button main-button" onClick={next}>Change the words</button>}
    </>
    const more = <>
      {!saved && <p role="status" className="fault m-0">Not saved. Keep this page open.</p>}
      {before && !source && <p className="m-0">You marked these answers. {now.goals.map(g => GOALS.find(x => x.goal.who === g.who && x.goal.how === g.how)?.say ?? g.how).join('. ')}.</p>}
      {oldSetup(now.habit) ? <div className="grid gap-1">
        <p className="m-0">Earlier, {share(now.habit.early)}, {dates(now.habit.early)}.</p>
        <p className="m-0">{habitLine(now.habit)}</p>
        {oldPaths(now) && <b>{oldPaths(now)}</b>}
      </div> : <p className="m-0">{habitLine(context ? { ...now.habit, team: 'We' } : now.habit)}</p>}
      <button type="button" className="toggle justify-self-start" onClick={() => show('last')}>{FINISH}</button>
      <Sentences habit={now.habit} />
    </>
    return (
      <Shell madeUpRound={madeUpRound} context={context} tone="night" title="The arrows" loops>
        {source
          ? <RecordedResult together={together} world={world} shown={now} source={source} mine={mine} action={action}>{more}</RecordedResult>
          : <Reveal onRead={onRead} key={now.sealHash} world={world} shown={now} alone={alone} sawBefore={room.shown.slice(0, -1).some((s) => s.scene.id === now.scene.id)} action={action}>{more}</Reveal>}
        {startOver}
      </Shell>
    )
  }
  if (coach.phase === 'finished' && shown) {
    const other = anotherHabit(room.habitId)
    return (
      <Shell madeUpRound={madeUpRound} tone="night" title="The answer" loops>
        <CardView world={world} roomId={room.id} line={coach.line} card={coach.card} shown={shown} alone={alone}
          recording={source && { ...source, wording: shown.wording, comparison: mine && countLine(shown, mine) }}>
          {!together && shareable(room) && <CopyRound room={room} />}
          {together ? <button type="button" className="toggle" onClick={() => restart()}>Start over</button>
            : other && <button type="button" className="toggle" onClick={() => restart(other)}>Another team</button>}
        </CardView>
      </Shell>
    )
  }
  return null
}
