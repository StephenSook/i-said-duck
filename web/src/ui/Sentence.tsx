// The first sentence and the answers a coach marks. The first page needs only this, so the bigger forms can come later.
import { useState } from 'react'
import { keep, kept } from '../local/keep.ts'
import { GOALS } from './words.ts'

export const FIRST_WORDS = 'Somebody clear the alarm box before we go in.'

/** A text that survives a reload of this tab. */
export function useKept(slot: string, first: string) {
  const [text, setText] = useState(() => kept<string>(slot) ?? first)
  const [saved, setSaved] = useState(true)
  return [text, (next: string) => { setText(next); setSaved(keep(slot, next)) }, saved] as const
}

export function PickGoals({ picked, onChange, disabled }: { picked: number[]; disabled?: boolean; onChange: (picked: number[]) => void }) {
  return (
    <fieldset disabled={disabled} className="m-0 grid gap-2 border-0 p-0"><legend className="mb-1 p-0 font-black">Answers you would be happy with</legend>
      {GOALS.map((g, i) => (
        <label key={g.say} className="choice"><input type="checkbox" checked={picked.includes(i)} onChange={() => onChange(picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i].sort((a, b) => a - b))} />{g.say}</label>
      ))}
    </fieldset>
  )
}
