import { localDate } from '../local/library.ts'
import { drawComparison, savePicture } from './save.ts'
import { runFacts } from '../local/recorded.ts'
import { goalResult } from '../local/lines.ts'
import { FeelLine, Paths } from './Paths.tsx'
import type { Shown } from '@duck/contracts'
import { createContext, Fragment, useContext, useState, type ReactNode } from 'react'
import type { LocalShown, Room } from '../local/room.ts'
import type { World } from '../map/route.ts'
import { Peek } from '../ui/Poster.tsx'
import { useStill } from '../ui/motion.ts'
import { answerSource } from '../ui/source.ts'
import { ExampleAnswers, PickedBecause, SourceTag } from '../ui/SourceTag.tsx'
import { Title } from '../ui/Title.tsx'
import { changeLine, diffWords, type Piece } from './diff.ts'
import { closeCall } from './closeCall.ts'
import { Picture } from './Picture.tsx'
import { CoachVoice } from './CoachVoice.tsx'
import { ReplayMap, useReplay } from './PlayBack.tsx'
import { clockEnd } from './replay.ts'
import { missingRounds, roundLabel, seenEarlier } from './history.ts'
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

type CompareProps = {
  world: World; beforeWorld?: World; controlWorld?: World; now: Shown; before: Shown; control: Shown | null; alone: boolean; recordings?: Room['recordings']; children?: ReactNode
}

// The page and the picture must use the same attempts, including a recording in place of the visitor's drawing.
export function comparison({ world, beforeWorld = world, controlWorld = world, now, before, control, alone, recordings }: CompareProps) {
  const same = now.kind === 'same-words'
  const displayed = (s: LocalShown): LocalShown => recordings?.[s.id]?.rounds?.[0]?.shown ?? s
  const first = displayed(before)
  const last = displayed(now)
  const pieces = diffWords(first.wording, last.wording)
  const list: LocalShown[] = control ? [before, control, now] : [before, now]
  const panels = list.map(attempt => {
    const floor = attempt === before ? beforeWorld : attempt === control ? controlWorld : world
    const source = recordings?.[attempt.id]
    const shown = displayed(attempt)
    const title = attempt !== before ? KIND[attempt.kind] : same ? 'The first time' : shown.kind === 'first' ? 'First words' : 'Old words'
    const facts = source ? runFacts(source) : groupLine(shown, alone, seenEarlier(shown, list))
    return { attempt, floor, shown, title, facts, source, date: source ? '' : localDate(shown.sealedAt) }
  })
  const rounds = last.scene.id === first.scene.id
    ? 'The first and last maps show the same round again.'
    : control && last.scene.id === displayed(control).scene.id
      ? 'The last two maps show the same round again.'
      : 'Two similar rounds, not the same one.'
  const change = jobChange(first, last, control && displayed(control))
  const note = [same ? 'The words did not change.' : changeLine(pieces), rounds,
    alone && !panels.some(p => p.source) && 'This shows how the test works.',
    !same && 'We cannot tell if the new words helped.'].filter(Boolean).join(' ')
  return { panels, pieces, same, change, note }
}

export function Compare(props: CompareProps) {
  const { now, alone, children } = props
  const still = useStill()
  const [notice, setNotice] = useState('')
  const example = useContext(ExampleAnswers)
  const result = comparison(props)
  const { panels, pieces, same, change, note } = result
  const ends = panels.map(p => clockEnd(p.shown))
  const save = async () => {
    const picture = example ? { ...result, panels: panels.map(p => ({ ...p, facts: 'Example answers' })) } : result
    setNotice(await savePicture(drawComparison(picture, window.innerWidth < 768), 'side-by-side.png'))
  }
  return (
    <>
      <Title lines={same ? ['Same words', 'again'] : ['Side by side']} className="title-row" />
      <div className="result-options mb-4 flex min-w-0 flex-wrap items-center gap-2 print:hidden">
        {children}
        {example !== 'watch' && <button type="button" className="toggle" onClick={save}>Save as picture</button>}
        <span role="status">{notice}</span>
      </div>
      <p className="big-line mb-4 me-32 min-h-24 w-fit lg:max-w-2xl">{change}</p>
      <SharedClock key={now.id} ends={ends} step={still}>
        <Peek />
        {panels.map(({ attempt, floor, shown: s, title, source, facts }, i) => {
          const { status, reason } = goalResult(s)
          const call = callLine(s)
          const spent = spentLine(s)
          return (
            <section key={attempt.id} className="card relative grid content-start gap-3">
              <h2 className="m-0 text-2xl font-black">{title}</h2>
              <p className="compare-words m-0">"{attempt === now && !same ? <Reworded pieces={pieces} /> : s.wording}"</p>
              <CoachVoice voice={source?.rounds?.[0]?.voice} />
              <FeelLine shown={s} />
              <RoundMap world={floor} shown={s} end={ends[i]!} />
              <PickedBecause sceneId={s.scene.id} />
              <Paths world={floor} shown={s} />
              <p className="sr-only">{!s.coachReading && status !== 'uncertain' && openLine(s.reading, s)} {s.seats.filter(a => a.state !== 'answered').map(a => `Seat ${a.seat}, ${seatState[a.state]}. `)}</p>
              <div className="grid gap-1">
                <SourceTag from="counted" madeUp={s.scene.madeUp} />
                {s.answers.length > 0 && <SourceTag {...answerSource(alone && !source)} />}
                {s.answers.length > 0 && <p className="m-0">{countPlans(s.reading)}</p>}
                {call && <p className="m-0">{call}</p>}
                {s.coachReading && <p className="m-0">{ourLine(s)}</p>}
                {status === 'uncertain' && !reason && <p className="m-0">{closeCall(s)}</p>}
                {spent && <p className="m-0">{spent}</p>}
                {!example && <p className="m-0 text-base">{facts}</p>}
              </div>
            </section>
          )
        })}
      </SharedClock>
      <div className="card mt-4 lg:mt-6"><p className="m-0 max-w-[65ch]">{note}</p></div>
    </>
  )
}

/** Every round of this session, the widest split first. */
export function RoundsSoFar({ rounds }: { rounds: Shown[] }) {
  if (rounds.length < 2) return null
  const missing = missingRounds(rounds)
  return (
    <section className="grid gap-2">
      <h2 className="m-0 text-xl font-black">Rounds so far, widest split first</h2>
      {missing && <p className="m-0">{missing}</p>}
      <ol className="m-0 grid list-none gap-2 p-0">
        {worstFirst(rounds).map((s) => (
          <li key={s.id} className="round-row"><b>{summary(s)}</b><span>{roundLabel(s)}. "{s.wording}"</span></li>
        ))}
      </ol>
    </section>
  )
}
