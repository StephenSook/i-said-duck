import type { Goal } from '@duck/contracts'
import { useState, type ComponentProps } from 'react'
import { DraftWarning } from '../ui/StepShell.tsx'
import { NewWords } from '../ui/CoachForms.tsx'
import { PickGoals } from '../ui/Sentence.tsx'
import { GOALS } from '../ui/words.ts'
import { keep, kept } from './keep.ts'

type Props = Omit<ComponentProps<typeof NewWords>, 'onGo'> & {
  onGo: (wording: string, goals: Goal[]) => void
}

export function Reword({ onGo, ...props }: Props) {
  const slot = props.slot && props.slot + '-goals'
  const [picked, setPicked] = useState(() => {
    const saved = slot && kept<number[]>(slot)
    if (Array.isArray(saved) && saved.every(i => Number.isInteger(i) && GOALS[i])) return saved
    const previous = props.rounds.at(-1) ?? props.old
    return GOALS.flatMap(({ goal }, i) => previous.goals.some(g => g.who === goal.who && g.how === goal.how) ? [i] : [])
  })
  const [saved, setSaved] = useState(true)
  return (
    <NewWords {...props} onGo={words => onGo(words, picked.map(i => GOALS[i]!.goal))}>
      <PickGoals disabled={props.busy} picked={picked} onChange={next => { setPicked(next); if (slot) setSaved(keep(slot, next)) }} />
      {!saved && <DraftWarning>These choices will be lost if you close this page.</DraftWarning>}
    </NewWords>
  )
}
