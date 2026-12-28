import type { Draft, Shown } from '@duck/contracts'
import { useState, type ReactNode } from 'react'
import { Arrow, Dot, MapView, SET_UP, Spot } from '../map/MapView.tsx'
import { curveOf } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { Paths } from '../reveal/Paths.tsx'
import { Picture, ResultSummary } from '../reveal/Picture.tsx'
import { PlayBack } from '../reveal/PlayBack.tsx'
import { KIND } from '../reveal/say.ts'
import { Title } from '../ui/Title.tsx'
import { useStill } from '../ui/motion.ts'
import { countLine, runLabel, type RunSource } from './recorded.ts'

export function RecordedResult({ world, shown: practice, source, mine, children }: {
  world: World; shown: Shown; source: RunSource; mine: Draft | null; children: ReactNode
}) {
  const rounds = source.rounds && source.rounds.length > 1 ? source.rounds : null
  const shown = rounds?.[0]?.shown ?? practice
  const spot = shown.notes.spot
  const [playing, setPlaying] = useState(false)
  const still = useStill()
  return (
    <div className="grid gap-4 pt-4">
      <Title lines={[countLine(shown, mine)]} size="md" />
      <p className="typed m-0 text-xl font-black">"{shown.wording}"</p>
      <div className={rounds && !mine ? 'grid' : 'grid gap-4 md:grid-cols-2'}>
        <section className="card grid content-start gap-3">
          <h2 className="m-0 text-xl font-black">{runLabel(source)}</h2>
          {playing ? <PlayBack world={world} shown={shown} still={still} alone={false} /> : <Picture world={world} shown={shown} />}
          <Paths world={world} shown={shown} />
          <ResultSummary shown={shown} verdict />
          {source.sawRoundBefore && <p className="m-0">They saw this round before.</p>}
          <button type="button" className="toggle justify-self-start" onClick={() => setPlaying(!playing)}>{playing ? 'Show all arrows' : 'Play it back'}</button>
        </section>
        {(!rounds || mine) && <div className="card grid content-start gap-3">
          {mine && <>
            <h2 className="m-0 text-xl font-black">You</h2>
            <MapView world={world} label="Your arrow" showNames={false}>
              <Spot points={spot} word={SET_UP} />
              <Arrow path={mine.path} curve={curveOf(mine.path, world, spot)} hold={mine.hold} seat={1} mine label={false} />
              <Dot at={mine.path[0]!} name="You" mine goes={mine.path} />
            </MapView>
          </>}
          {!rounds && children}
        </div>}
      </div>
      {rounds && <>
        <section aria-label="They tried again" className="grid gap-4">
          <h2 className="m-0"><Title as="span" size="md" lines={['They tried again']} /></h2>
          <p className="m-0 font-black">{source.group}. The same five people.</p>
          <div className="grid gap-4 md:grid-cols-2">
            {rounds.map(round => (
              <section key={round.shown.id} className="card grid content-start gap-3">
                <h3 className="m-0 text-2xl font-black">{KIND[round.shown.kind]}</h3>
                <p className="compare-words m-0">"{round.shown.wording}"</p>
                <Picture world={world} shown={round.shown} />
                <Paths world={world} shown={round.shown} />
                <ResultSummary shown={round.shown} verdict />
                <p className="m-0 text-base">{runLabel(round)} {round.sawRoundBefore && 'They saw this round before.'}</p>
              </section>
            ))}
          </div>
        </section>
        <div className="card grid gap-3">{children}</div>
      </>}
    </div>
  )
}
