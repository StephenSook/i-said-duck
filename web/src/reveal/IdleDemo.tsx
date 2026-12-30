import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { madeUp, type Content } from '../content.ts'
import { cardJob, goalResult, lastLine } from '../local/lines.ts'
import { recordingsForScene, runFacts } from '../local/recorded.ts'
import { idleRun, type Playback } from '../local/replay.ts'
import { after, before, world } from '../story/example.ts'
import { suggestedLine } from '../ui/CoachForms.tsx'
import { usePaused } from '../ui/loops.ts'
import { useClock, useStill } from '../ui/motion.ts'
import { goalsUsed, share } from '../ui/words.ts'
import { Reworded } from './Compare.tsx'
import { diffWords } from './diff.ts'
import { changeAt, demoDuration, idlePlayback } from './idle.ts'
import { Picture, RecordedSummary } from './Picture.tsx'
import { countPlans, habitCounts, jobLine } from './say.ts'
import './example.css'

const revealAt = 5.8
const end = changeAt + revealAt
const recorded = 'Recorded run, not you'
const pieces = diffWords(before.wording, after.wording)

export function exampleAt(time: number) {
  const second = time >= changeAt
  const t = second ? time - changeAt : time
  return {
    shown: second ? after : before,
    changing: second && t < 1.5,
    drawn: Math.min(1, Math.max(0, (t - 1.5) / 4)),
    settled: t >= revealAt,
  }
}

function lines(shown: typeof before) {
  return [jobLine(shown), countPlans(shown.reading)] as const
}

const transcript = [before, after].map(s => [s.wording, ...lines(s)].join(' ')).join(' ')

function Round({ shown, changing, drawn, settled }: ReturnType<typeof exampleAt>) {
  const [title, detail] = lines(shown)
  return <div className="example-round">
    <p className="sentence">"{changing ? <Reworded pieces={pieces} /> : shown.wording}"</p>
    <Picture world={world} shown={shown} drawn={drawn} inOrder settled={settled} />
    <div>
      <p className="big-words text-night">{settled ? title : '\u00a0'}</p>
      <p className="m-0">{settled ? detail : '\u00a0'}</p>
    </div>
  </div>
}

function ExampleCard({ rounds }: { rounds?: Playback['rounds'] }) {
  const round = rounds?.at(-1)
  const shown = round?.shown ?? after
  const { habit, goals } = shown
  const { team, status } = goalResult(shown)
  const line = suggestedLine(shown)
  const job = cardJob(team, line, false)
  const card = { ...line, ...job, leftOpen: status !== 'met' || !job.who,
    early: habit.early, later: habit.later, others: habit.others }
  return <div className="grid gap-2 text-base leading-tight">
    <h2 className="m-0 text-xl">Coach's card</h2>
    <p className="m-0 text-xl font-black sm:text-2xl">{lastLine(card, habit, shown, !!round)}</p>
    <p className="m-0">{round && runFacts(round, rounds?.length) + ' '}{goalsUsed(goals)}</p>
    <div className="text-sm">
      <b>{habit.team}, {habit.ability.toLowerCase()}</b>
      {habitCounts(habit, card).map(([name, , c, period]) =>
        <p className="m-0" key={name}>{name}: {share(c)}, {period}</p>)}
    </div>
  </div>
}

type Close = (tryIt: boolean) => void

export function Example({ paused = false, onClose, recording }: { paused?: boolean; onClose?: Close; recording?: Playback }) {
  const reduced = useStill()
  const still = reduced || paused
  const [held, hold] = useState(false)
  const duration = onClose ? end : (recording?.rounds.length ?? 2) * changeAt
  const [time, , replay] = useClock(!held, duration, still && !!onClose)
  const done = time >= duration
  const dialog = useRef<HTMLDialogElement>(null)
  const description = useId()
  useLayoutEffect(() => { dialog.current?.showModal() }, [])

  const index = Math.min(Math.floor(time / changeAt), (recording?.rounds.length ?? 2) - 1)
  const round = recording?.rounds[index]
  const frame = exampleAt(still ? revealAt : time - index * changeAt)
  const card = <div className="card example-card" data-recording={recording ? true : undefined}>
    <div className="flex items-center gap-2 font-bold">
      <span className="tag">{recording ? recorded : 'Example'}</span><span>made up</span>
      {onClose && <button className="toggle ml-auto" onClick={() => dialog.current?.close()}>Close</button>}
    </div>
    {done && !onClose ? <ExampleCard rounds={recording?.rounds} /> : recording && round ? <div className="example-play">
      <div className="example-round">
        <p className="sentence">"{round.shown.wording}"</p>
        <Picture world={recording.world} shown={round.shown} drawn={frame.drawn} settled={frame.settled} />
        <div className={frame.settled ? '' : 'invisible'}>
          <RecordedSummary shown={round.shown} source={round} rounds={recording.rounds.length} />
        </div>
      </div>
    </div> : <div aria-hidden="true" className={still ? 'example-pair' : 'example-play'}>
      {still && <Round {...exampleAt(revealAt)} />}
      <Round {...exampleAt(still ? end : time)} />
    </div>}
    {onClose && <div className="flex flex-wrap items-center justify-center gap-2 text-base">
      {!still && <button className="toggle px-3" onClick={done ? replay : () => hold(!held)}>
        {done ? 'Play again' : held ? 'Resume' : 'Pause'}
      </button>}
      {done && <>
        <button className="button px-3" onClick={() => dialog.current?.close('try')}>Try it yourself</button>
        <Link className="toggle px-3" to="/#tour">Watch the whole round</Link>
      </>}
    </div>}
  </div>

  if (onClose) return <dialog ref={dialog} aria-label="Example" aria-describedby={description} data-made-up={world.madeUp}
    className="example-dialog" onClose={e => onClose(e.currentTarget.returnValue === 'try')}>
    <p className="sr-only" id={description}>Made up. {transcript}</p>
    {card}
  </dialog>
  return <div data-idle-demo="" data-made-up={recording?.world.madeUp ?? world.madeUp} aria-hidden="true"
    className="fixed inset-0 z-50 grid touch-none place-items-center bg-night p-2 select-none print:hidden">
    {card}
  </div>
}

function blocked() {
  return document.hidden || !!document.querySelector('dialog[open], [role="dialog"], :is(input, textarea, select, [contenteditable]):focus')
    || [...document.querySelectorAll<HTMLInputElement>('textarea, input:not([type=hidden], [type=checkbox], [type=radio])')].some(field => field.value)
}

// Keep the visit in memory across Back and route changes. A reload starts fresh.
let playedHome = false
export default function IdleDemo({ repeat = false, open = false, onClose, content = madeUp, sceneId }: {
  content?: Content; sceneId?: string; repeat?: boolean; open?: boolean; onClose?: Close
}) {
  const paused = usePaused()
  const [playing, play] = useState<Playback | 'example' | null>(null)
  const run = recordingsForScene(content, sceneId ?? content.scenes[0]!.scene.id)[0]
  const [runs, setRuns] = useState(0)
  useEffect(() => {
    if (open || paused || (!repeat && playedHome)) return
    let top = 0
    return idlePlayback(window, on => {
      if (on) {
        if (!repeat) playedHome = true
        top = scrollY
        setRuns(n => n + 1)
      } else if (scrollY !== top) window.scrollTo({ top, behavior: 'instant' })
      play(on && !run ? 'example' : null)
    }, repeat, blocked, run && (async signal => {
      const result = await idleRun(content, run)
      if (!signal.aborted) play(result)
      return demoDuration(result.rounds.length)
    }))
  }, [repeat, paused, open, content, run])
  if (open && onClose) return <Example paused={paused} onClose={onClose} />
  return <>
    <span role="status" className="sr-only">{playing && runs === 1 && (playing === 'example' ? 'A made-up example shows two sentences and their arrows.' : recorded)}</span>
    {playing === 'example' ? <Example /> : playing && <Example recording={playing} />}
  </>
}
