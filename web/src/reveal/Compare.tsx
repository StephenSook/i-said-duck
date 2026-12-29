import { runFacts } from '../local/recorded.ts'
import { goalResult } from '../local/lines.ts'
import { FeelLine, Paths } from './Paths.tsx'
import type { Shown } from '@duck/contracts'
import { createContext, Fragment, useContext, type ReactNode } from 'react'
import type { LocalShown, Room } from '../local/room.ts'
import type { World } from '../map/route.ts'
import { Peek } from '../ui/Poster.tsx'
import { useStill } from '../ui/motion.ts'
import { answerSource } from '../ui/source.ts'
import { PickedBecause, SourceTag } from '../ui/SourceTag.tsx'
import { Title } from '../ui/Title.tsx'
import { changeLine, diffWords, type Piece } from './diff.ts'
import { closeCall } from './closeCall.ts'
import { Picture } from './Picture.tsx'
import { ReplayMap, useReplay } from './PlayBack.tsx'
import { clockEnd } from './replay.ts'
import { seenEarlier } from './history.ts'
import { KIND, callLine, countPlans, groupLine, jobChange, openLine, ourLine, seatState, spentLine, summary, worstFirst } from './say.ts'

/** Old words struck out, new words marked. Never by colour alone. */
export function Reworded({ pieces }: { pieces: Piece[] }) {
  const runs: Piece[] = []
  for (const p of pieces) {
    const last = runs.at(-1)
    if (last?.is === p.is) runs[runs.length - 1] = { is: p.is, text: `${last.text} ${p.text}` }
    else runs.push(p)
  }
  return (
    <span data-diff="">{runs.map((p, i) => (
      <Fragment key={i}>{i > 0 && ' '}{p.is === 'gone' ? <del><span className="sr-only">Removed </span>{p.text}</del> : p.is === 'new' ? <ins><span className="sr-only">Added </span>{p.text}</ins> : p.text}</Fragment>
    ))}</span>
  )
}

// Only the maps and controls need the clock. Keep the words and results still.
const Second = createContext<number | null>(null)

function SharedClock({ ends, step, children }: { ends: number[]; step: boolean; children: ReactNode }) {
  const { at, slider, button } = useReplay(Math.max(...ends), { step })
  return <div className="relative">
    <div className="card sticky top-0 z-4 mb-4 flex items-center gap-3 px-4 py-2 lg:mb-6">
      {button}
      {/* The coach holds the right edge of this bar, so the slider stops before her hand. */}
      <input {...slider} className={slider.className + ' me-12 flex-1'} aria-label="Round time"
        aria-valuetext={at === null ? 'All paths' : `Second ${+at.toFixed(1)}`} />
    </div>
    <Second value={at}>
      <div className={`grid gap-4 lg:gap-6 ${ends.length === 3 ? 'lg:grid-cols-3' : 'md:grid-cols-2'}`}>{children}</div>
    </Second>
  </div>
}

function RoundMap({ world, shown, end }: { world: World; shown: LocalShown; end: number }) {
  const time = useContext(Second)
  const at = time === null ? null : Math.min(time, end)
  return <div>
    <b data-second="">{at === null ? 'All paths' : `Second ${+at.toFixed(1)}${at === end ? ' (end)' : ''}`}</b>
    <div aria-hidden="true">{at === null ? <Picture world={world} shown={shown} /> : <ReplayMap world={world} shown={shown} at={at} />}</div>
  </div>
}

/** Show each attempt on its own map. A same-words round sits beside them at the same size. */
export function Compare({ world, beforeWorld = world, controlWorld = world, now, before, control, alone, recordings, children }: {
  world: World; beforeWorld?: World; controlWorld?: World; now: Shown; before: Shown; control: Shown | null; alone: boolean; recordings?: Room['recordings']; children?: ReactNode
}) {
  const still = useStill()
  const same = now.kind === 'same-words'
  const displayed = (s: LocalShown): LocalShown => recordings?.[s.id]?.rounds?.[0]?.shown ?? s
  const first = displayed(before)
  const last = displayed(now)
  const pieces = diffWords(first.wording, last.wording)
  const list: LocalShown[] = control ? [before, control, now] : [before, now]
  const ends = list.map(s => clockEnd(displayed(s)))
  const rounds = last.scene.id === first.scene.id
    ? 'The first and last maps show the same round again.'
    : control && last.scene.id === displayed(control).scene.id
      ? 'The last two maps show the same round again.'
      : 'Two similar rounds, not the same one.'
  return (
    <>
      <Title lines={same ? ['Same words', 'again'] : ['Side by side']} className="title-row" />
      <p className="big-line mb-4 me-32 w-fit lg:max-w-2xl">{jobChange(first, last, control && displayed(control))}</p>
      <SharedClock key={now.id} ends={ends} step={still}>
        <Peek />
        {list.map((attempt, i) => {
          const floor = attempt === before ? beforeWorld : attempt === control ? controlWorld : world
          const source = recordings?.[attempt.id]
          const s = displayed(attempt)
          const { status, reason } = goalResult(s)
          const call = callLine(s)
          const spent = spentLine(s)
          return (
            <section key={attempt.id} className="card relative grid content-start gap-3">
              <h2 className="m-0 text-2xl font-black">{attempt === before ? (same ? 'The first time' : KIND.first === KIND[s.kind] ? 'First words' : 'Old words') : KIND[attempt.kind]}</h2>
              <p className="compare-words m-0">"{attempt === now && !same ? <Reworded pieces={pieces} /> : s.wording}"</p>
              <FeelLine shown={s} />
              <RoundMap world={floor} shown={s} end={ends[i]!} />
              <PickedBecause sceneId={s.scene.id} />
              <Paths world={floor} shown={s} />
              <p className="sr-only">{!s.coachReading && status !== 'uncertain' && openLine(s.reading)} {s.seats.filter(a => a.state !== 'answered').map(a => `Seat ${a.seat}, ${seatState[a.state]}. `)}</p>
              <div className="grid gap-1">
                <SourceTag from="counted" madeUp={s.scene.madeUp} />
                {s.answers.length > 0 && <SourceTag {...answerSource(alone && !source)} />}
                {s.answers.length > 0 && <p className="m-0">{countPlans(s.reading)}</p>}
                {call && <p className="m-0">{call}</p>}
                {s.coachReading && <p className="m-0">{ourLine(s.reading)}</p>}
                {status === 'uncertain' && !reason && <p className="m-0">{closeCall(s)}</p>}
                {spent && <p className="m-0">{spent}</p>}
                <p className="m-0 text-base">{source ? runFacts(source) : groupLine(s, alone, seenEarlier(s, list))}</p>
              </div>
            </section>
          )
        })}
      </SharedClock>
      <div className="card mt-4 grid gap-3 lg:mt-6 lg:flex lg:items-center lg:justify-between lg:gap-6">
        <p className="m-0 max-w-[65ch]">
          {same ? 'The words did not change.' : changeLine(pieces)} {rounds}{' '}
          {alone && !list.some(s => recordings?.[s.id]) && 'This shows how the test works. '}
          {!same && 'We cannot tell if the new words helped.'}
        </p>
        {children && <div className="result-options flex min-w-0 flex-wrap gap-2">{children}</div>}
      </div>
    </>
  )
}

/** Every round of this session, the widest split first. */
export function RoundsSoFar({ rounds }: { rounds: Shown[] }) {
  if (rounds.length < 2) return null
  return (
    <section className="grid gap-2">
      <h2 className="m-0 text-xl font-black">Rounds so far, widest split first</h2>
      <ol className="m-0 grid list-none gap-2 p-0">
        {worstFirst(rounds).map((s) => (
          <li key={s.id} className="round-row"><b>{summary(s)}</b><span>Round {rounds.indexOf(s) + 1}. "{s.wording}"</span></li>
        ))}
      </ol>
    </section>
  )
}
