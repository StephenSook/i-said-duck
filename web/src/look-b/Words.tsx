import type { Notes, PublicScene } from '@duck/contracts'
import { useId, useRef } from 'react'
import { madeUp } from '../content.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { dates, share } from '../ui/words.ts'
import { Bar } from './Bar.tsx'
import { Foot } from './Foot.tsx'
import { Title } from './Title.tsx'
import { Coach, CoachPeek, type CoachPose } from './art/Coach.tsx'
import { MOVES, firstTime, gsap, useGSAP, useIdle, usePaused } from './motion.ts'

/** The coach, her sentence and the map. The first screen shows the sentence. Later she can change it. */
export function Words({ tone, title, pose, scene, notes, text, onText, action, onGo, fault, opens = false }: {
  tone: 'sun' | 'sky'; title: readonly string[]; pose: CoachPose; scene: PublicScene; notes: Notes; text: string; onText?: (text: string) => void
  action: string; onGo: () => void; fault: string | null; opens?: boolean
}) {
  const page = useRef<HTMLDivElement>(null)
  const id = useId()
  useIdle(page, usePaused())
  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add(MOVES, () => {
      if (!opens || !firstTime('look-b-open')) return
      // The one big moment: the words swing in, and the wire that starts as one line falls open into five.
      const tl = gsap.timeline()
      tl.from('.lb-title .lb-word', { rotation: -30, duration: 0.9, ease: 'elastic.out(1,0.8)', stagger: 0.06 })
      gsap.utils.toArray<SVGGElement>('.lb-first [data-part="wire"]').forEach((wire) => {
        const strands = wire.querySelectorAll('[data-part="strand"]')
        tl.from(strands, { rotation: (i: number) => [-62, -22, 24, 48, 92][i] ?? 0, svgOrigin: '0 0', duration: 0.9, ease: 'elastic.out(1,0.8)', stagger: 0.03 }, 0.4)
      })
      const end = () => tl.progress(1)
      addEventListener('pointerdown', end, { once: true, capture: true })
      addEventListener('keydown', end, { once: true, capture: true })
      return () => { removeEventListener('pointerdown', end, true); removeEventListener('keydown', end, true) }
    })
  }, { scope: page })

  return (
    <div ref={page} className={`lb lb-${tone}`}>
      <div className="lb-first">
        <Bar />
        <main className="lb-stage">
          <Title lines={title} />
          <div className="lb-stage-grid">
            <div className="lb-card card">
              <div className="lb-peek"><CoachPeek wire={pose === 'says'} /></div>
              <div className="lb-card-in">
                <div className="lb-say">
                  {onText ? (
                    <label className="lb-sentence" htmlFor={id}><small>Your sentence</small>
                      <textarea id={id} className="lb-field" rows={3} maxLength={200} value={text} onChange={(e) => onText(e.target.value)} />
                    </label>
                  ) : <p className="lb-sentence"><small>The coach says</small>"{text}"</p>}
                  <p className="lb-note">{notes.text} <span>{dates(notes.early)}</span></p>
                  {fault && <p className="fault" role="alert">{fault}</p>}
                  <button type="button" className="button lb-main" onClick={onGo}>{action}</button>
                </div>
                <div className="lb-mapbox">
                  <MapView world={madeUp.world} scene={scene} label={`Map of ${madeUp.world.name}. Your five start at the left. The ring is where the alarm box goes.`} showNames={false}>
                    <Spot points={notes.spot} word={share(notes.early)} />
                  </MapView>
                </div>
              </div>
              <div className="lb-coach"><Coach pose={pose} /></div>
            </div>
          </div>
        </main>
      </div>
      <Foot />
    </div>
  )
}
