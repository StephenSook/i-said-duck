import { ourTurret, perspective } from '../us.ts'
import type { Seat, View } from '@duck/contracts'
import { Five, Head } from '../art/Figures.tsx'
import { madeUp } from '../content.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { ABILITIES } from '../ground.ts'
import { MAX_ROUNDS, SEATS, viewFor, type apply, type Room } from '../local/room.ts'
import type { Side } from '../local/useSteps.ts'
import { CardView } from '../reveal/CardView.tsx'
import { Compare } from '../reveal/Compare.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { LastLine, NewWords } from '../ui/CoachForms.tsx'
import { Seats } from '../ui/Seats.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { habitLine, readable } from '../ui/words.ts'

type Of<P extends View['phase']> = Extract<View, { phase: P }>
type Tell = (role: Parameters<typeof apply>[1], msg: Parameters<typeof apply>[2]) => unknown

/** Every step after the first page, for one person who plays the coach and all five seats. */
export function Steps({ room, side, seat, coach, fault, saved, tell, show, restart }: {
  room: Room; side: Side; seat: Seat | null; coach: View; fault: string | null; saved: boolean; tell: Tell; show: (page: Side) => void; restart: (habitId?: string | null) => void
}) {
  const roundId = room.now.id
  const shown = room.shown.at(-1)
  const { world, places } = room.content
  const alone = !room.passing
  const context = room.habitId === ourTurret ? perspective(alone, coach.phase === 'revealed' ? coach.now.answers.length : undefined) : ''
  const reveal = () => tell('coach', { type: 'reveal', roundId })

  if (coach.phase === 'writing' && shown) return (
    <Shell context={context} tone="sky" title="Change the words" loops>
      <NewWords world={world} slot={`duck-words-${room.id}-${shown.sealHash}`} old={shown} rounds={room.shown} fault={fault} busy={false} onGo={(wording) => tell('coach', { type: 'seal', roundId, wording, goals: shown.goals })} />
    </Shell>
  )
  if (coach.phase === 'coach-waiting') {
    const me = seat ? viewFor(seat, room) as Of<'drawing'> : null
    return (
      <Shell context={context} tone="sun" title={me ? `Seat ${seat}` : 'Ready'} loops={!me}>
        {!saved && <p className="fault mt-0 mb-3" role="status">Not saved. If this page closes, your arrows are gone.</p>}
        {me ? (
          <div className="card">
            <DrawPad key={`${roundId}-${seat}`} slot={`duck-draft-alone-${me.round.sealHash}-${seat}`} world={world} round={me.round} seat={seat!} places={places[me.round.scene.id]!.toSorted((a, b) => a.name.localeCompare(b.name))}
              roundEndsAt={me.round.roundEndsAt} abilities={ABILITIES} fault={fault} onLock={(draft) => tell(seat!, { type: 'lock', roundId, draft })}>
              <div className="seat-head"><Head seat={seat!} /><Title lines={[`Seat ${seat} of 5`]} size="md" /></div>
              <Seats locked={room.now.answers.map((a) => a.seat)} you={seat} />
              <p className="typed m-0 text-2xl leading-tight font-black">"{me.round.wording}"</p>
              <p className="m-0 text-base">{readable(me.round.notes.text)} {!context && alone && <b>All five are you.</b>}</p>
            </DrawPad>
            {alone && room.now.answers.length > 0 && <button type="button" className="toggle mt-3" onClick={reveal}>Show it with {room.now.answers.length} of 5</button>}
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
      </Shell>
    )
  }
  if (coach.phase === 'revealed') {
    const { now, before, control } = coach
    const full = room.shown.length >= MAX_ROUNDS
    const next = () => tell('coach', { type: 'next', roundId })
    if (side === 'last') return <Shell context={context} tone="sky" title="The last line" loops><LastLine world={world} slot={`duck-line-${room.id}-${now.sealHash}`} shown={now} fault={fault} busy={false} onBack={() => show('')} onGo={(line) => tell('coach', { type: 'finish', roundId, ...line })} /></Shell>
    if (side === 'compare' && before) return (
      <Shell context={context} tone="sky" title="Side by side" loops>
        <Compare world={world} now={now} before={before} control={control} alone={alone}>
          {full && <p className="m-0 self-center">That was the last round.</p>}
          <button type="button" className="button" onClick={() => show('last')}>Write the last line</button>
          {!full && <button type="button" className="toggle" onClick={next}>Change the words again</button>}
        </Compare>
      </Shell>
    )
    return (
      <Shell context={context} tone="night" title="The arrows" loops>
        <Reveal key={now.sealHash} world={world} shown={now} alone={alone} sawBefore={room.shown.slice(0, -1).some((s) => s.scene.id === now.scene.id)}
          action={<>
            {fault && <p className="fault m-0" role="alert">{fault}</p>}
            {before
              ? <button type="button" className="button main-button" onClick={() => show('compare')}>Put both side by side</button>
              : <button type="button" className="button main-button" onClick={next}>Change the words</button>}
          </>}>
          <p className="m-0">{habitLine(context ? { ...now.habit, team: 'We' } : now.habit)}</p>
          <button type="button" className="toggle justify-self-start" onClick={() => show('last')}>Finish with these words</button>
        </Reveal>
      </Shell>
    )
  }
  if (coach.phase === 'finished' && shown) {
    const other = madeUp.scenes.find((s) => s.habitId !== shown.habit.id)?.habitId
    return (
      <Shell tone="night" title="The answer" loops>
        <CardView world={world} roomId={room.id} line={coach.line} card={coach.card} shown={shown} alone={alone}>
          <button type="button" className="button" onClick={() => restart(other)}>{shown.habit.state === 'dead' ? 'Back to the first team' : 'Try another team'}</button>
        </CardView>
      </Shell>
    )
  }
  return null
}
