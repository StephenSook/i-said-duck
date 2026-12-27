import type { Shown } from '@duck/contracts'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { World } from '../map/route.ts'
import { useClock, useStill } from '../ui/motion.ts'
import { dates, share } from '../ui/words.ts'
import { Picture, type Extra } from './Picture.tsx'
import { PlayBack } from './PlayBack.tsx'
import { TimeStrip } from './TimeStrip.tsx'
import { countPlans, goalLine, groupLine, inArrows, openLine, seatsSay, spentLine, spotLine, whoIsTogether } from './say.ts'

export { Picture } from './Picture.tsx'

// Dots, then every arrow at once, then a pause so eyes can compare, then the spot, then one sentence.
export const AT = { dots: 0.3, arrows: 0.45, drawn: 1.05, spot: 1.65, words: 2.1, next: 2.4 }
const between = (t: number, from: number, to: number) => Math.max(0, Math.min(1, (t - from) / (to - from)))

/**
 * `alone` means one person drew for all five. `big` is the screen everybody looks at: it never shows the good answers.
 * Everything keeps its place from the first frame, so nothing jumps when the words come in.
 */
export function Reveal({ world, shown, children, mine, guess, alone = false, big = false, sawBefore = false }: {
  world: World; shown: Shown; children?: ReactNode; alone?: boolean; big?: boolean; sawBefore?: boolean
} & Omit<Extra, 'stood'>) {
  const still = useStill()
  const [t, finish] = useClock(true, AT.next, still)
  const moving = t < AT.next
  useEffect(() => {
    if (!moving) return
    addEventListener('keydown', finish)
    addEventListener('pointerdown', finish)
    return () => { removeEventListener('keydown', finish); removeEventListener('pointerdown', finish) }
  })
  const [side, setSide] = useState<'' | 'replay' | 'stood'>('')
  const map = useRef<HTMLDivElement>(null)
  // The buttons can sit below the map on a phone, so bring the map back into view.
  const look = (to: typeof side) => { setSide(to); map.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }) }
  const eased = 1 - (1 - between(t, AT.arrows, AT.drawn)) ** 3
  const missing = shown.seats.filter((s) => s.state !== 'answered').map((s) => s.seat)
  const spent = spentLine(shown)
  const said = t >= AT.words
  const after = (on: boolean) => ({ className: 'reveal-part', 'data-on': on, inert: !on })

  return (
    <div className="@container"><div className="grid items-start gap-4 @4xl:grid-cols-12 @4xl:gap-6">
      <div className="reveal-side @4xl:col-span-8">
        <div className="card order-1 grid scroll-mt-2 gap-3" ref={map}>
        {side === 'replay' ? <PlayBack world={world} shown={shown} still={still} />
          : <Picture world={world} shown={shown} seen={between(t, 0, AT.dots)} drawn={eased} settled={t >= AT.spot} mine={mine} guess={t >= AT.next ? guess : undefined} stood={side === 'stood' ? shown.habit.cells : undefined} />}
        {side === 'stood' && <p className="m-0" role="status">The player stood here in these rounds. {share(shown.habit.early)} from the spot, {dates(shown.habit.early)}.</p>}
        </div>
        <div className="card order-3">
          <div {...after(said)}>
            {side !== 'replay' && <TimeStrip shown={shown} />}
            <div className={`flex flex-wrap gap-2 ${side === 'replay' ? '' : 'mt-3'}`} inert={moving}>
              <button type="button" className="toggle" aria-pressed={side === 'replay'} onClick={() => look(side === 'replay' ? '' : 'replay')}>{side === 'replay' ? 'Show all arrows' : 'Play it back'}</button>
              <button type="button" className="toggle" aria-pressed={side === 'stood'} onClick={() => look(side === 'stood' ? '' : 'stood')}>Where the player stood</button>
            </div>
          </div>
        </div>
      </div>
      <div className="reveal-side @4xl:col-span-4">
        <p className="sr-only" role="status">{said ? inArrows(`${countPlans(shown.reading)} ${spotLine(shown)}`) : ''}</p>
        <div className="card order-2">
          <div {...after(said)}>
            <h1 className={`title ${big ? 'title-xl' : 'title-lg'}`} style={{ '--lines': 2 } as CSSProperties}>{countPlans(shown.reading)}</h1>
            <div className="grid gap-3">
              <p className={`m-0 leading-snug font-extrabold ${big ? 'text-3xl' : 'text-xl'}`}>{spotLine(shown)}</p>
              {!big && <p className="m-0">{goalLine(shown)}</p>}
              {shown.reading.sure && shown.answers.length > 0 && <p className="m-0">{openLine(shown.reading)}</p>}
              {spent && !big && <p className="m-0">{spent}</p>}
              {missing.length > 0 && <p className="m-0"><b>{seatsSay(missing)}:</b> no answer.</p>}
              {shown.answers.length > 1 && <p className="m-0 text-base">{whoIsTogether(shown.reading)}</p>}
              <PlayersSaid shown={shown} />
              {guess && <p className="m-0 text-base">The dashed line is your guess for seat {guess.seat}. It is never scored or saved.</p>}
              <p className="m-0 text-base">{groupLine(shown, alone, sawBefore)}</p>
            </div>
          </div>
        </div>
        {children && <div className="order-4"><div {...after(!moving)}>{children}</div></div>}
      </div>
    </div></div>
  )
}

/** The words players tapped stay dark and underlined. The rest goes grey. Without any taps, the plain sentence. */
export function PlayersSaid({ shown }: { shown: Shown }) {
  if (!shown.reasons.length) return <p className="typed m-0">"{shown.wording}"</p>
  const said = new Set(shown.reasons.map((r) => r.reason.word.toLowerCase()))
  return (
    <p className="typed m-0" data-said=""><b>Players said: </b>
      {shown.wording.split(/(\s+)/).map((w, i) => {
        const hit = said.has(w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ''))
        return hit ? <u key={i} className="font-black decoration-4 underline-offset-4">{w}</u> : <span key={i} className="unsaid">{w}</span>
      })}
    </p>
  )
}
