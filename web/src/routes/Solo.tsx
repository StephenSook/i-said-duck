import type { Goal, View } from '@duck/contracts'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { madeUp } from '../content.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { ABILITIES, roundEnd } from '../ground.ts'
import { SEATS, apply, newRoom, viewFor } from '../local/room.ts'
import { sealHash, secret } from '../local/seal.ts'
import { useSteps, type Side, type StepLink } from '../local/useSteps.ts'
import { closest } from '../local/words.ts'
import { CardView } from '../reveal/CardView.tsx'
import { Compare } from '../reveal/Compare.tsx'
import { Opening } from '../reveal/Opening.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { FIRST_WORDS, LastLine, NewWords, PickGoals, useKept } from '../ui/CoachForms.tsx'
import { Seats } from '../ui/Seats.tsx'
import { Shell } from '../ui/Shell.tsx'
import { GOALS, habitLine, readable } from '../ui/words.ts'

const lines = (n: number) => ({ '--lines': n }) as CSSProperties
type Of<P extends View['phase']> = Extract<View, { phase: P }>
/** A habit with no round, or one we do not know, opens the first round as usual. */
const start = (link: StepLink | null, habitId?: string | null) => newRoom(madeUp, {
  revealAfter: 0, ...(habitId ? { habitId } : {}), ...(link && madeUp.scenes.some((s) => s.scene.id === link.round) ? { sceneId: link.round } : {}),
})

/** One person plays the coach and all five seats. Everything stays in this tab. */
export function Solo() {
  const { step, link, go } = useSteps(madeUp, start)
  const { room, side } = step
  const [fault, setFault] = useState<string | null>(null)
  const [saved, setSaved] = useState(true)
  const busy = useRef(false)
  const top = useRef<HTMLDivElement>(null)
  const coach = viewFor('coach', room)
  const seat = SEATS.find((s) => !room.now.answers.some((a) => a.seat === s)) ?? null
  const roundId = room.now.id
  const shown = room.shown.at(-1)
  const where = `${coach.phase}-${seat}-${room.shown.length}-${side}`
  useEffect(() => { scrollTo({ top: 0 }); top.current?.focus({ preventScroll: true }); setFault(null) }, [where])

  const tell = useCallback(async (...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) => {
    if (busy.current) return
    busy.current = true
    const salt = msg.type === 'seal' ? secret() : ''
    const hash = msg.type === 'seal' ? await sealHash(room.id, roundId, msg.wording.trim(), msg.goals, salt) : ''
    const next = apply(room, role, msg, { now: Date.now(), salt, hash })
    busy.current = false
    if ('refused' in next) return setFault(`${next.refused.why} ${next.refused.fix}`)
    // One arrow after another is one step, so Back leaves the drawing instead of undoing it seat by seat.
    setSaved(go({ room: next.room, side: '' }, msg.type === 'lock' ? 'replace' : 'push'))
  }, [room, roundId, go])
  const show = (page: Side) => go({ room, side: page })

  // A link with words in it opens on the drawing. Arrows never travel in a link.
  const opened = useRef('')
  useEffect(() => {
    if (!link || opened.current === link.words) return
    opened.current = link.words
    void tell('coach', { type: 'seal', roundId, wording: link.words, goals: [GOALS[0]!.goal] })
  }, [link, tell, roundId])

  let page
  if (coach.phase === 'writing' && !shown) {
    page = <Start key={coach.habit.id} view={coach} fault={fault} onHabit={(id) => go({ room: start(null, id), side: '' }, 'replace')} onGo={(wording, goals) => tell('coach', { type: 'seal', roundId, wording, goals })} />
  } else if (coach.phase === 'writing') {
    page = (
      <Shell tone="sky" title="Change the words">
        <NewWords world={madeUp.world} slot={`duck-words-${room.id}-${roundId}`} old={shown!} rounds={room.shown} fault={fault} busy={false} onGo={(wording) => tell('coach', { type: 'seal', roundId, wording, goals: shown!.goals })} />
      </Shell>
    )
  } else if (coach.phase === 'coach-waiting') {
    const me = seat ? viewFor(seat, room) as Of<'drawing'> : null
    page = (
      <Shell tone="sun" title={me ? `Seat ${seat}` : 'Ready'}>
        {!saved && <p className="fault mt-0 mb-3" role="status">Not saved. If this page closes, your arrows are gone.</p>}
        {me ? (
          <div className="card">
            <DrawPad key={`${roundId}-${seat}`} slot={`duck-draft-alone-${me.round.sealHash}-${seat}`} world={madeUp.world} round={me.round} seat={seat!} places={madeUp.places[me.round.scene.id]!.toSorted((a, b) => a.name.localeCompare(b.name))}
              roundEndsAt={roundEnd(me.round.scene)} abilities={ABILITIES} fault={fault} onLock={(draft) => tell(seat!, { type: 'lock', roundId, draft })}>
              <h1 className="title title-md">Seat {seat} of 5</h1>
              <Seats locked={room.now.answers.map((a) => a.seat)} you={seat} />
              <p className="typed m-0 text-2xl leading-tight font-black">"{me.round.wording}"</p>
              <p className="m-0 text-base">{readable(me.round.notes.text)} <b>All five are you</b>, because nobody has answered this yet.</p>
            </DrawPad>
            {room.now.answers.length > 0 && <button type="button" className="toggle mt-3" onClick={() => tell('coach', { type: 'reveal', roundId })}>Show it with {room.now.answers.length} of 5</button>}
          </div>
        ) : (
          <div className="grid max-w-[34rem] gap-6 pt-6">
            <h1 className="title title-xl" style={lines(2)}>Five arrows locked</h1>
            <Seats locked={SEATS} you={null} />
            <p className="m-0 text-xl">Same sentence, five seats. Now see them together.</p>
            <button type="button" className="button justify-self-start" onClick={() => tell('coach', { type: 'reveal', roundId })}>Show all five</button>
          </div>
        )}
      </Shell>
    )
  } else if (coach.phase === 'revealed') {
    const { now, before, control } = coach
    const next = () => tell('coach', { type: 'next', roundId })
    if (side === 'last') page = <Shell tone="sky" title="The last line"><LastLine world={madeUp.world} slot={`duck-line-${room.id}-${now.id}-${now.scene.id}`} shown={now} fault={fault} busy={false} onBack={() => show('')} onGo={(line) => tell('coach', { type: 'finish', roundId, ...line })} /></Shell>
    else if (side === 'compare' && before) page = (
      <Shell tone="sky" title="Side by side">
        <Compare world={madeUp.world} now={now} before={before} control={control} alone>
          <button type="button" className="button" onClick={() => show('last')}>Write the last line</button>
          <button type="button" className="toggle" onClick={next}>Change the words again</button>
        </Compare>
      </Shell>
    )
    else page = (
      <Shell tone="sky" title="All five arrows">
        <Reveal key={now.sealHash} world={madeUp.world} shown={now} alone sawBefore={room.shown.slice(0, -1).some((s) => s.scene.id === now.scene.id)}>
          <div className="card grid gap-3">
            <p className="m-0">{habitLine(now.habit)}</p>
            {fault && <p className="fault m-0" role="alert">{fault}</p>}
            {before
              ? <button type="button" className="button" onClick={() => show('compare')}>Put both side by side</button>
              : <button type="button" className="button" onClick={next}>Change the words</button>}
            <button type="button" className="toggle" onClick={() => show('last')}>Finish with these words</button>
          </div>
        </Reveal>
      </Shell>
    )
  } else if (coach.phase === 'finished' && shown) {
    const other = madeUp.scenes.find((s) => s.habitId !== shown.habit.id)?.habitId
    page = (
      <Shell tone="night" title="The answer">
        <CardView world={madeUp.world} roomId={room.id} line={coach.line} card={coach.card} shown={shown}>
          <button type="button" className="button" onClick={() => go({ room: start(null, other), side: '' })}>{shown.habit.state === 'dead' ? 'Back to the first team' : 'Try another team'}</button>
        </CardView>
      </Shell>
    )
  }
  return <div ref={top} tabIndex={-1} className="outline-none">{page}</div>
}

function Start({ view, onHabit, onGo, fault }: { view: Of<'writing'>; onHabit: (id: string) => void; onGo: (wording: string, goals: Goal[]) => void; fault: string | null }) {
  const id = useId()
  const ready = madeUp.habits.filter((h) => madeUp.scenes.some((s) => s.habitId === h.id))
  const [text, setText, saved] = useKept('duck-words-start', FIRST_WORDS)
  const [edit, setEdit] = useState(text !== FIRST_WORDS)
  const [picked, setPicked] = useState([0])
  const { habit, notes } = view
  const near = edit && text !== FIRST_WORDS ? closest(text, madeUp.recorded) : null
  return (
    <Shell tone="sun" title="I Said Duck">
      <div className="relative grid grid-cols-1 gap-y-4 lg:grid-cols-12 lg:gap-x-6">
        <h1 className="title title-xl lg:col-span-7" style={lines(2)}>Same words.<br />Five ways.</h1>
        <div className="card relative z-10 grid gap-4 lg:col-span-8 lg:grid-cols-[1.25fr_1fr]">
          <Opening world={madeUp.world} scene={view.scene} habit={habit} spot={notes.spot} label={readable(notes.text)} />
          <form className="first-words flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onGo(text, picked.map((i) => GOALS[i]!.goal)) }}>
            <label className="flex flex-wrap items-center gap-2" htmlFor={`${id}-h`}><b>Opponent</b>
              <select id={`${id}-h`} className="pick min-w-[13rem] flex-1" value={habit.id} onChange={(e) => onHabit(e.target.value)}>
                {ready.map((h) => <option key={h.id} value={h.id}>{h.team}, {h.map}</option>)}
              </select>
            </label>
            <p className="m-0">{readable(notes.text)}</p>
            {edit ? (
              <>
                <label className="grid gap-1" htmlFor={`${id}-w`}><b>Your sentence</b>
                  <textarea id={`${id}-w`} className="field" rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
                </label>
                {near && near.wording !== text
                  ? <p className="typed m-0" role="status">Is this what you mean? "{near.wording}" <button type="button" className="toggle" onClick={() => setText(near.wording)}>Yes, use it</button></p>
                  : <p className="m-0 text-base" role="status">Nobody has answered this yet, so you draw all five.</p>}
                <PickGoals picked={picked} onChange={setPicked} />
              </>
            ) : <p className="typed m-0 text-2xl leading-tight font-black">The coach says: "{text}"</p>}
            {fault && <p className="fault m-0" role="alert">{fault}</p>}
            {!saved && <p className="fault m-0" role="status">Not saved. If this page closes, your sentence is gone.</p>}
            <div className="mt-auto flex flex-wrap gap-2">
              <button className="button flex-1 whitespace-nowrap">Draw what you would do</button>
              {!edit && <button type="button" className="toggle" onClick={() => setEdit(true)}>Use my words</button>}
            </div>
          </form>
        </div>
        <img src="/coach-and-five.webp" alt="" width={900} height={869} className="pointer-events-none absolute right-[-24px] bottom-[-48px] hidden w-[40%] max-w-[560px] lg:block" />
      </div>
    </Shell>
  )
}
