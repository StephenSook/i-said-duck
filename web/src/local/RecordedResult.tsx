import type { Draft, Shown } from '@duck/contracts'
import type { ReactNode } from 'react'
import type { World } from '../map/route.ts'
import { FeelLine, Paths } from '../reveal/Paths.tsx'
import { Picture, RecordedSummary } from '../reveal/Picture.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { CoachVoice } from '../reveal/CoachVoice.tsx'
import { KIND } from '../reveal/say.ts'
import { PickedBecause } from '../ui/SourceTag.tsx'
import { Title } from '../ui/Title.tsx'
import { goalsUsed } from '../ui/words.ts'
import { runFacts, type RunSource } from './recorded.ts'
import { countLine } from './replay.ts'

export function RecordedResult({ world, shown, source, mine, together, action, children }: {
  world: World; shown: Shown; source: RunSource; mine: Draft | null | undefined; together?: boolean; action: ReactNode; children: ReactNode
}) {
  const rounds = source.rounds && source.rounds.length > 1 ? source.rounds : null
  const group = <>
    <b className="typed">"{shown.wording}"</b>
    <CoachVoice voice={source.rounds?.[0]?.voice} />
    <span>{runFacts(source)}</span>
    <span>{goalsUsed(shown.goals)}</span>
  </>
  const next = <>
    {mine !== undefined && <p className="m-0 text-xl font-black">{countLine(shown, mine)}</p>}
    {action}
  </>
  return (
    <Reveal world={world} shown={shown} visitor={mine} phone={!!together} group={group} action={next}
      below={rounds && (
        <section aria-label="They tried again" className="grid gap-4 pt-6">
          <h2 className="m-0"><Title as="span" size="md" lines={['They tried again']} /></h2>
          <p className="m-0 font-black">{source.group}. The same five people.</p>
          <div className={rounds.length === 3 ? 'grid gap-4 lg:grid-cols-3' : 'grid gap-4 md:grid-cols-2'}>
            {rounds.map(round => (
              <section key={round.shown.id} className="card grid content-start gap-3">
                <h3 className="m-0 text-2xl font-black">{KIND[round.shown.kind]}</h3>
                <p className="compare-words m-0">"{round.shown.wording}"</p>
                {round !== rounds[0] && <CoachVoice voice={round.voice} />}
                <p className="m-0 text-base">{goalsUsed(round.shown.goals)}</p>
                <FeelLine shown={round.shown} />
                <Picture world={world} shown={round.shown} />
                <PickedBecause sceneId={round.shown.scene.id} />
                <Paths world={world} shown={round.shown} />
                <RecordedSummary shown={round.shown} source={round} rounds={rounds.length} />
              </section>
            ))}
          </div>
        </section>
      )}>
      {children}
    </Reveal>
  )
}
