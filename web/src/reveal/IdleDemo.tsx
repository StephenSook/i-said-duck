import { useEffect, useState } from 'react'
import { sample } from '../content.ts'
import { practice } from '../table/practice.ts'
import { usePaused } from '../ui/loops.ts'
import { useClock, useStill } from '../ui/motion.ts'
import { firstWords } from '../ui/Sentence.tsx'
import { idlePlayback } from './idle.ts'
import { Picture } from './Picture.tsx'
import { GOALS } from '../ui/words.ts'
import { resultLines } from './say.ts'

// Only the bundled map and its saved walks, even when another season is open.
const example = { madeUp: true, places: ['Back yard', 'The corner', 'Long gate', 'Top stairs', 'Garden'] }
function exampleRound() {
  const choices = new FormData()
  example.places.forEach((place, i) => choices.set('place' + (i + 1), place))
  const round = practice(choices, sample, sample.scenes[0], { seat: 2, ability: 'Drone', goal: GOALS[0]!.goal })
  return { ...round, wording: firstWords(round.habit) }
}

const revealAt = 5.8
export function Example() {
  const [round] = useState(exampleRound)
  const still = useStill()
  const [time] = useClock(true, revealAt, still)
  const drawn = Math.min(1, Math.max(0, (time - 1.5) / 4))
  const revealed = time >= revealAt
  const { title, count } = resultLines(round)
  return (
    <div data-idle-demo="" data-made-up={example.madeUp} aria-hidden="true"
      className="fixed inset-0 z-50 grid touch-none place-items-center bg-night p-2 select-none print:hidden">
      <div className="card grid w-full max-w-4xl gap-3 [&_.map]:max-h-[min(60svh,100svh-280px)]">
        <div className="flex items-center gap-3 font-bold"><span className="tag">Example</span>The coach says</div>
        <p className="sentence">"{round.wording}"</p>
        <Picture world={sample.world} shown={round} drawn={drawn} inOrder settled={revealed} />
        <p className="big-words text-night">{revealed ? title : '\u00a0'}</p>
        {count && <p className="m-0">{revealed ? count : '\u00a0'}</p>}
      </div>
    </div>
  )
}

function blocked() {
  return document.hidden || !!document.querySelector('dialog[open], [role="dialog"], :is(input, textarea, select, [contenteditable]):focus')
    || [...document.querySelectorAll<HTMLInputElement>('textarea, input:not([type=hidden], [type=checkbox], [type=radio])')].some(field => field.value)
}

// Keep the visit in memory across Back and route changes. A reload starts fresh.
let playedHome = false
export default function IdleDemo({ repeat = false }: { repeat?: boolean }) {
  const paused = usePaused()
  const [playing, play] = useState(false)
  const [runs, setRuns] = useState(0)
  useEffect(() => {
    if (paused || (!repeat && playedHome)) return
    let top = 0
    return idlePlayback(window, on => {
      if (on) {
        if (!repeat) playedHome = true
        top = scrollY
        setRuns(n => n + 1)
      } else if (scrollY !== top) window.scrollTo({ top, behavior: 'instant' })
      play(on)
    }, repeat, blocked)
  }, [repeat, paused])
  return <>
    <span role="status" className="sr-only">{playing && runs === 1 && 'In this example, one sentence leads to five arrows on the map.'}</span>
    {playing && <Example />}
  </>
}
