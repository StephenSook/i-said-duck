import type { Shown, View } from '@duck/contracts'
import { useEffect, useState } from 'react'
import { keep, kept } from './keep.ts'

/** Every round this page has been shown, oldest first. The contract sends the newest one and the ones beside it, so the page remembers the rest. */
export function useSeen(view: View | null, slot: string): Shown[] {
  const [seen, setSeen] = useState<Shown[]>(() => kept<Shown[]>(slot) ?? [])
  if (view?.phase === 'revealed') {
    const missing = [view.before, view.control, view.now].filter((s) => s !== null).filter((s) => !seen.some((x) => x.id === s.id))
    if (missing.length) setSeen([...seen, ...missing])
  }
  useEffect(() => { if (seen.length) keep(slot, seen) }, [seen, slot])
  return seen
}

/** The round with the old words. The contract will carry it in `writing` as `before`. Until then the page's own memory has it. */
export const oldRound = (view: Extract<View, { phase: 'writing' }> & { before?: Shown | null }, seen: Shown[]): Shown | null =>
  view.before ?? seen.findLast((s) => s.kind !== 'same-words') ?? null
export const sawBefore = (now: Shown, seen: Shown[]) => seen.some((s) => s.id !== now.id && s.scene.id === now.scene.id && seen.indexOf(s) < seen.findIndex((x) => x.id === now.id))
