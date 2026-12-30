// The first sentence and the answers a coach marks. The first page needs only this, so the bigger forms can come later.
import { useState } from 'react'
import { keep, kept } from '../local/keep.ts'
import { GOALS } from './words.ts'

export const firstWords = ({ ability }: { ability: string }) => `Somebody clear the ${ability.toLowerCase()} before we go in.`
export const FIRST_WORDS = firstWords({ ability: 'Alarm box' })

/** A text that survives a reload of this tab. */
export function useKept(slot: string, first: string) {
  const [text, setText] = useState(() => {
    const old = slot ? kept<unknown>(slot) : null
    return typeof old === 'string' && old.length <= 200 ? old : first
  })
  const [saved, setSaved] = useState(true)
  return [text, (next: string) => { setText(next); if (slot) setSaved(keep(slot, next)) }, saved] as const
}

type Sentence = { text?: string; picked?: number[] }

export function useSentence(slot: string, first: string, opening = 0) {
  const [draft, setDraft] = useState<Sentence>(() => {
    const old = slot ? kept<Sentence | string>(slot) : null
    const text = typeof old === 'string' ? old : old?.text
    const picked = typeof old === 'object' ? old?.picked : null
    return {
      ...(typeof text === 'string' && text.length <= 200 ? { text } : {}),
      ...(Array.isArray(picked) && picked.every(i => Number.isInteger(i) && GOALS[i]) ? { picked: [...new Set(picked)] } : {}),
    }
  })
  const [saved, setSaved] = useState(true)
  const change = (next: Sentence) => { setDraft(next); if (slot) setSaved(keep(slot, next)) }
  return { picked: draft.picked ?? [opening], typed: draft.text !== undefined, text: draft.text ?? first, saved, setText: (text: string) => change({ ...draft, text }), setPicked: (picked: number[]) => change({ ...draft, picked }) }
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
