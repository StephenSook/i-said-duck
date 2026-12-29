import { WhatIf } from '../coach/WhatIf.tsx'
import type { Draft, Shown } from '@duck/contracts'
import { useState, type ReactNode } from 'react'
import type { World } from '../map/route.ts'
import { Paths } from '../reveal/Paths.tsx'
import { Picture, RecordedSummary, YourArrow } from '../reveal/Picture.tsx'
import { PlayBack } from '../reveal/PlayBack.tsx'
import { KIND, resultTitle } from '../reveal/say.ts'
import { Title } from '../ui/Title.tsx'
import { useStill } from '../ui/motion.ts'
import { runFacts, type RunSource } from './recorded.ts'
import { countLine } from './replay.ts'

export function RecordedResult({ world, shown: practice, source, mine, together, children }: {
  world: World; shown: Shown; source: RunSource; mine: Draft | null; together?: boolean; children: ReactNode
}) {
  const rounds = source.rounds && source.rounds.length > 1 ? source.rounds : null
  const shown = source.rounds?.[0]?.shown ?? practice
  const [playing, setPlaying] = useState(false)
  const still = useStill()
  return (
    <div className="grid gap-4 pt-4">
      <Title lines={[resultTitle(shown)]} size="md" />
      <p className="typed m-0 text-xl font-black">"{shown.wording}"</p>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card grid content-start gap-3" aria-label={together ? 'Coach screen' : 'Recorded group'} data-viewer={together ? 'coach' : undefined}>
          {together && <h2 className="m-0 text-xl font-black">Coach</h2>}
          {playing ? <PlayBack world={world} shown={shown} still={still} alone={false} /> : <WhatIf shown={shown} world={world}><Picture world={world} shown={shown} /></WhatIf>}
          <Paths world={world} shown={shown} />
          <RecordedSummary shown={shown} source={source} />
          <button type="button" className="toggle justify-self-start" onClick={() => setPlaying(!playing)}>{playing ? 'Show all arrows' : 'Play it back'}</button>
        </section>
        <section className="card grid content-start gap-3" aria-label={together ? 'Phone' : undefined} data-viewer={together ? 'phone' : undefined}>
          <p className="m-0 text-xl font-black">{countLine(shown, mine)}</p>
          {mine && <>
            <h2 className="m-0 text-xl font-black">You</h2>
            <YourArrow world={world} shown={shown} mine={mine} />
          </>}
          {together && <>
            <h2 className="m-0 text-xl font-black">The five</h2>
            <Picture world={world} shown={shown} />
            <p className="m-0 text-base">{runFacts(source)}</p>
          </>}
          {!rounds && children}
        </section>
      </div>
      {rounds && <>
        <section aria-label="They tried again" className="grid gap-4 pt-6">
          <h2 className="m-0"><Title as="span" size="md" lines={['They tried again']} /></h2>
          <p className="m-0 font-black">{source.group}. The same five people.</p>
          <div className={rounds.length === 3 ? 'grid gap-4 lg:grid-cols-3' : 'grid gap-4 md:grid-cols-2'}>
            {rounds.map(round => (
              <section key={round.shown.id} className="card grid content-start gap-3">
                <h3 className="m-0 text-2xl font-black">{KIND[round.shown.kind]}</h3>
                <p className="compare-words m-0">"{round.shown.wording}"</p>
                <Picture world={world} shown={round.shown} />
                <Paths world={world} shown={round.shown} />
                <RecordedSummary shown={round.shown} source={round} rounds={rounds.length} />
              </section>
            ))}
          </div>
        </section>
        <div className="card grid gap-3">{children}</div>
      </>}
    </div>
  )
}
