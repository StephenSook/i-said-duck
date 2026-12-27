import type { Shown } from '@duck/contracts'
import { useEffect, useRef } from 'react'
import { madeUp } from '../content.ts'
import { Picture } from '../reveal/Reveal.tsx'
import { countPlans, spotLine } from '../reveal/say.ts'
import { useClock, useStill } from '../ui/motion.ts'
import { Bar } from './Bar.tsx'
import { Foot } from './Foot.tsx'
import { Title } from './Title.tsx'
import { Leaning, PLAYERS } from './art/Players.tsx'
import { plansOf } from './example.ts'
import { MOVES, gsap, useGSAP, useIdle, usePaused } from './motion.ts'

// Dots, then every arrow at once, then a pause so eyes can compare, then the spot, the sentence and the button.
const AT = { arrows: 0.45, drawn: 1.05, spot: 1.65, words: 2.1, next: 2.4 }
const names = (seats: readonly number[]) => seats.length < 2 ? String(seats[0]) : `${seats.slice(0, -1).join(', ')} and ${seats[seats.length - 1]}`

export function Answer({ shown, own, onNext, fault }: { shown: Shown; own: boolean; onNext: () => void; fault: string | null }) {
  const page = useRef<HTMLDivElement>(null)
  const still = useStill()
  const [t, finish] = useClock(true, AT.next, still)
  const done = t >= AT.next
  useIdle(page, usePaused() || !done)
  useEffect(() => {
    if (done) return
    addEventListener('keydown', finish)
    addEventListener('pointerdown', finish)
    return () => { removeEventListener('keydown', finish); removeEventListener('pointerdown', finish) }
  })

  // Five pairs of hands hold the edge from the start. The heads come up to look when the open spot shows.
  const rise = useRef<gsap.core.Timeline>(null)
  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add(MOVES, () => {
      const tl = gsap.timeline()
      tl.from('.lean [data-part="rise"]', { y: 440, duration: 0.8, ease: 'elastic.out(1.2,0.8)', stagger: { each: 0.06, from: 'center' } }, AT.spot)
      rise.current = tl
    })
  }, { scope: page })
  useEffect(() => { if (done && rise.current && rise.current.time() < AT.next - 0.1) rise.current.progress(1) }, [done])

  const drawn = 1 - (1 - Math.max(0, Math.min(1, (t - AT.arrows) / (AT.drawn - AT.arrows)))) ** 3
  // One person filled every seat, so the page counts arrows and never claims five people.
  const say = (words: string) => own ? words.replace(/people|person/, (w) => w === 'people' ? 'arrows' : 'arrow') : words
  const [people, plans] = say(countPlans(shown.reading)).split(', ') as [string, string]
  return (
    <div ref={page} className="lb lb-night on-night">
      <Bar />
      <main className="lb-answer">
        <div className="lb-crowd" aria-hidden="true">{PLAYERS.map((who) => <div className="lb-lean" key={who}><Leaning who={who} /></div>)}</div>
        <div className="lb-card card lb-result">
          <div className="lb-mapbox"><Picture world={madeUp.world} shown={shown} drawn={drawn} settled={t >= AT.spot} /></div>
          <div className="lb-facts" aria-live="polite">
            <p className="lb-tag">{own ? 'All five are you' : 'Made-up example, not real people'}</p>
            <div className="lb-later" data-on={t >= AT.words}><Title lines={[`${people},`, plans]} /></div>
            <p className="lb-plain lb-later" data-on={t >= AT.words}>{say(spotLine(shown))}</p>
            <table className="lb-table lb-later" data-on={t >= AT.words}>
              <thead><tr><th scope="col">Who</th><th scope="col">Goes to</th><th scope="col" className="num">There by</th></tr></thead>
              <tbody>{plansOf(shown).map((p) => <tr key={p.seats.join()}><th scope="row">{names(p.seats)}</th><td>{p.place}</td><td className="num">{p.second.toFixed(0)} s</td></tr>)}</tbody>
            </table>
            {fault && <p className="fault" role="alert">{fault}</p>}
            <button type="button" className="button lb-main lb-later" data-on={done} onClick={onNext}>Change the words</button>
          </div>
        </div>
      </main>
      <Foot />
    </div>
  )
}
