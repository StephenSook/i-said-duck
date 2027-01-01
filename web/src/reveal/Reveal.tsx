import { WhatIf } from '../coach/WhatIf.tsx'
import './result.css'
import { CoachRead } from './CoachRead.tsx'
import type { LocalShown, ReadRound } from '../local/room.ts'
import { FeelLine, Paths } from './Paths.tsx'
import { ourTurret, attack } from '../us.ts'
import { TableView } from '../table/TableView.tsx'
import type { Shown } from '@duck/contracts'
import { lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { availableClips } from '../source/clipSource.ts'
import { Crowd, Five } from '../art/Figures.tsx'
import type { World } from '../map/route.ts'
import { answerSource } from '../ui/source.ts'
import { ExampleAnswers, PickedBecause, SourceTag } from '../ui/SourceTag.tsx'
import { introduce } from '../ui/focus.ts'
import { Title } from '../ui/Title.tsx'
import { useClock, useStill } from '../ui/motion.ts'
import { goalResult } from '../local/lines.ts'
import { InLiveRoom } from '../local/inLiveRoom.ts'
import { liveParts, reasonParts } from '../local/words.ts'
import { dates, mixedPatches, share } from '../ui/words.ts'
import { closeCall } from './closeCall.ts'
import { Picture, type Extra } from './Picture.tsx'
import { PlayBack } from './PlayBack.tsx'
import { TimeStrip } from './TimeStrip.tsx'
import { plansOf, type Plan } from './plans.ts'
import { and, coachCredit, ourLine, extraWalkers, goalLine, groupLine, openLine, requestLine, resultLines, seatState, seatsSay, spentLine, spotLine, stayedPut, wordLines } from './say.ts'

export { Picture } from './Picture.tsx'
const WhatHappened = lazy(() => import('./WhatHappened.tsx'))

// Dots, then every arrow at once, then a pause so eyes can compare, then the spot, then one sentence.
export const AT = { dots: 0.3, arrows: 0.45, drawn: 1.05, spot: 1.65, words: 2.1, next: 2.4 }
const between = (t: number, from: number, to: number) => Math.max(0, Math.min(1, (t - from) / (to - from)))

/**
 * `action` is the one next step, beside the map. `children` is what can wait, below it.
 * `alone` means one person drew for all five. `big` is the screen everybody looks at: it never shows the good answers.
 * Everything keeps its place from the first frame, so nothing jumps when the words come in.
 */
export function Reveal({ world, shown, onRead, busy = false, readNotice, action, children, group, below, visitor, phone, mine, guess, alone = false, big = false, sawBefore = false }: {
  world: World; shown: LocalShown; onRead?: ReadRound; busy?: boolean; readNotice?: ReactNode
  group?: ReactNode; below?: ReactNode; phone?: boolean
  action?: ReactNode; children?: ReactNode; alone?: boolean; big?: boolean; sawBefore?: boolean
} & Omit<Extra, 'stood'>) {
  const example = useContext(ExampleAnswers)
  const [keyboard] = useState(() => typeof document !== 'undefined' && document.documentElement.hasAttribute('data-keyboard'))
  const still = useStill() || keyboard
  const [t, finish] = useClock(true, AT.next, still)
  const [skipped, setSkipped] = useState(false)
  const moving = t < AT.next
  useEffect(() => {
    if (!moving) return
    const skip = () => { setSkipped(true); finish() }
    addEventListener('keydown', skip)
    addEventListener('pointerdown', skip)
    return () => { removeEventListener('keydown', skip); removeEventListener('pointerdown', skip) }
  })
  const live = useContext(InLiveRoom)
  const us = shown.habit.id === ourTurret
  const [table, showTable] = useState(false)
  const [at, setAt] = useState(shown.entryAt)
  const [side, setSide] = useState<'' | 'replay' | 'stood' | 'after'>('')
  const recording = !moving && !live && !big && !mine && !group && shown.answers.length === 5 &&
    availableClips(shown.scene.madeUp)?.after?.includes(shown.scene.id)
  const map = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (side && side !== 'after' && map.current && document.documentElement.hasAttribute('data-keyboard')) {
      introduce(map.current, side === 'replay' ? 'input' : '[data-stood-note]')
    }
  }, [side])
  // The buttons sit below the map, so bring the map back into view.
  const look = (to: typeof side) => { setSide(to); if (!document.documentElement.hasAttribute('data-keyboard')) map.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' }) }
  const eased = 1 - (1 - between(t, AT.arrows, AT.drawn)) ** 3
  const timing = { seen: between(t, 0, AT.dots), drawn: eased, settled: t >= AT.spot }
  const states = new Set(shown.seats.map(s => s.state).filter(state => state !== 'answered'))
  const { title, call, count } = resultLines(shown)
  const { status, reason } = goalResult(shown)
  const spot = count ? '' : status === 'uncertain' && !reason ? closeCall(shown) + ' So we do not score it.' : spotLine(shown)
  const headline = count ? [shown.coachReading && !big ? '' : call, extraWalkers(shown)].filter(Boolean).join(' ') : reason || (big ? spot : requestLine(shown, alone) || spot)
  const showVerdict = shown.coachReading ? shown.coachReading !== 'unsure' : status === 'missed'
  const verdict = !big && showVerdict ? goalLine(shown) : ''
  const spent = spentLine(shown)
  const said = t >= AT.words
  const plans = useMemo(() => plansOf(shown, world), [shown, world])
  const places = useMemo(() => [...new Set(plans.flatMap(p => p.label ? [p.label] : []))], [plans])
  const who = (p: Plan) => and(p.seats.map(s => s === mine ? `${s} (you)` : String(s)))
  const after = (on: boolean) => ({ className: 'reveal-part', 'data-on': on, inert: !on })

  useLayoutEffect(() => {
    // A press that ends the opening is still on its way to a button, so the page must not move under it. A view beside others leaves the focus alone.
    if (said && map.current && !map.current.closest('.tile, [data-viewer]') && document.activeElement === document.body) introduce(map.current, 'h1', skipped)
  }, [said, skipped])
  return (
    <div onKeyDown={e => {
      if (side && e.key === 'Escape') {
        controls.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
        setSide('')
      }
    }} className="reveal" data-side={side || 'arrows'} style={{ '--rows': Math.max(1, plans.length) } as CSSProperties}>
      {shown.answers.length === 5 && (stayedPut(shown) ? <Five doing="sees" /> : <Crowd up={skipped ? 'still' : t >= AT.spot} />)}
      <div className="card reveal-card" ref={map}>
        <div className="reveal-map result-options" aria-label={phone ? 'Coach screen' : undefined} data-viewer={phone ? 'coach' : undefined}>
          {phone && <b>Coach</b>}
          {side === 'replay' ? <PlayBack world={world} shown={shown} still={still} alone={alone} visitor={phone ? null : visitor} />
            : side === 'after' && recording ? <Suspense fallback={<p role="status">Getting the recording.</p>}>
              <WhatHappened key={shown.scene.id} world={world} shown={shown} still={still} />
            </Suspense>
            : <WhatIf shown={shown} world={world} coach={!big && !mine && !!action} ready={!moving && !side}>
              <div aria-hidden="true"><Picture world={world} shown={shown} places={places} {...timing} visitor={phone ? null : visitor} mine={mine} guess={t >= AT.next ? guess : undefined} stood={side === 'stood' ? shown.habit.cells : undefined} /></div>
            </WhatIf>}
          <PickedBecause sceneId={shown.scene.id} />
          {group && <div className="grid gap-1 text-base">{group}</div>}
          {side === 'stood' && <p className="m-0" data-stood-note="">{us ? 'Our defender' : 'The player'} stood here in these rounds. {share(shown.habit.early)} from the spot, {dates(shown.habit.early)}{mixedPatches(shown.habit.boxes, 'early')}.</p>}
        </div>
        <div className="reveal-facts" aria-label={phone ? 'Phone' : undefined} data-viewer={phone ? 'phone' : undefined}>
          {phone && <div className="reveal-map"><b>Phone</b><Picture world={world} shown={shown} {...timing} visitor={visitor} /></div>}
          <div {...after(said)}>
            <div className="reveal-said">
              <div className="grid gap-1">
                <div className="flex flex-wrap gap-1">
                  {!example && alone && shown.answers.length === 5 && !us && <p className="tag m-0 justify-self-start">All five are you</p>}
                  {shown.answers.length > 0 && <SourceTag {...answerSource(alone)} />}
                </div>
                {shown.coachReading && <p className="m-0 text-base">{coachCredit}</p>}
                <Title lines={count ? title.split(/ (?=has |have |cleared |kept |anything )/) : title.split(/(?<=,|Nobody|stayed) /)} stack={stayedPut(shown) ? 'narrow' : true} />
              </div>
              {count && <p className="m-0">{count}</p>}
              {shown.answers.length > 0 && headline && <p className="big-line">{headline}</p>}
              {plans.length > 0 && !stayedPut(shown) && <details className="text-base">
                <summary className="min-h-12 cursor-pointer py-3 font-bold text-deep-sky">What counts as one plan?</summary>
                <p className="m-0">Same place and level, same way in, about the same time and the same choice to use an ability at the spot. Everyone who stays put counts as one plan. Different places can be right. What counts is that somebody takes the job.</p>
              </details>}
              {plans.length > 0 && (
                <table className="plans">
                  <thead><tr><th scope="col">Who</th><th scope="col">Goes to</th><th scope="col" className="num">There at</th></tr></thead>
                  <tbody>{plans.map(p => (
                    <tr key={p.seats.join()}>
                      <th scope="row"><span className="seat-label">{p.seats.length === 1 ? 'Seat ' : 'Seats '}</span>{who(p)}</th>
                      <td>{p.place}{p.detail && <span className="block text-sm">{p.detail}</span>}</td>
                      <td className="num">{p.time}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
              <Paths world={world} shown={shown} />
              {[...states].map(state => <p key={state} className="m-0">
                <b>{seatsSay(shown.seats.filter(s => s.state === state).map(s => s.seat))}:</b> {seatState[state]}.
              </p>)}
              {!example && !group && <p className="m-0 text-base">{groupLine(shown, alone, sawBefore)}</p>}
            </div>
          </div>
          {action && <div {...after(!moving)}><div className="grid gap-3">{action}</div></div>}
        </div>
      </div>
      <div className="reveal-more result-options">
        <div className="card">
          <div {...after(said)}>
            {(us || live) && <>
              <button type="button" className="toggle mb-3" aria-expanded={table} onClick={() => showTable(!table)}>Table view</button>
              {table && <>{us && <p className="font-bold">{attack} near Bakery door</p>}<TableView world={world} shown={shown} at={at} onAt={setAt} still={still} /></>}
            </>}
            {side !== 'replay' && <TimeStrip shown={shown} alone={alone} />}
            <div ref={controls} className={`flex flex-wrap gap-2 ${side === 'replay' ? '' : 'mt-3'}`} inert={moving}>
              <button type="button" className={action ? 'toggle' : 'button'} aria-pressed={side === 'replay'} onClick={() => look(side === 'replay' ? '' : 'replay')}>{side === 'replay' ? 'Show all arrows' : 'Play it back'}</button>
              <button type="button" className="toggle" aria-pressed={side === 'stood'} onClick={() => look(side === 'stood' ? '' : 'stood')}>{us ? 'Where our defender stood' : 'Where the player stood'}</button>
              {recording && <button type="button" className="toggle" aria-pressed={side === 'after'} onClick={() => look(side === 'after' ? '' : 'after')}>
                {shown.scene.madeUp ? 'What happened in this round' : 'What they really did'}
              </button>}
            </div>
          </div>
        </div>
        <div className="card">
          <div {...after(said)}>
            <div className="grid gap-3">
              {shown.coachReading && <p className="m-0 text-base">{ourLine(shown)}</p>}
              {onRead && <CoachRead shown={shown} onRead={onRead} busy={busy}>{readNotice}</CoachRead>}
              {spot && spot !== headline && <p className="m-0">{spot}</p>}
              {verdict && verdict !== headline && <p className="m-0">{verdict}</p>}
              {!shown.coachReading && status !== 'uncertain' && shown.answers.length > 0 && <p className="m-0">{openLine(shown.reading, shown)}</p>}
              {spent && !big && <p className="m-0">{spent}</p>}
              <PlayersSaid shown={shown} />
              {guess && <p className="m-0 text-base">The dashed line is your guess for seat {guess.seat}. It is never scored.</p>}
            </div>
          </div>
          {children && <div {...after(!moving)}><div className="mt-3 grid gap-3">{children}</div></div>}
        </div>
      </div>
      {below && <div {...after(!moving)}>{below}</div>}
    </div>
  )
}

/** The words players tapped stay dark and underlined. The rest goes grey. Without any taps, the plain sentence. */
export function PlayersSaid({ shown }: { shown: Shown }) {
  const parts = (useContext(InLiveRoom) ? liveParts : reasonParts)(shown.wording)
  const said = new Set(shown.reasons.filter(r => shown.answers.some(a => a.seat === r.seat)).map(r => r.reason.word.toLowerCase()))
  const took = wordLines(shown)
  if (!parts.some(p => p.key && said.has(p.key))) return <p className="typed m-0">"{shown.wording}"<FeelLine shown={shown} /></p>
  return (
    <p className="typed m-0" data-said=""><b className="block">Players said</b>
      {parts.map(({ label: w, key }, i) => {
        const hit = key && said.has(key)
        return hit ? <u key={i} className="font-black decoration-4 underline-offset-4">{w}</u> : <span key={i} className="unsaid">{w}</span>
      })}
      <FeelLine shown={shown} />
      {took.map(line => <span key={line} className="mt-1 block text-base">{line}</span>)}
    </p>
  )
}
