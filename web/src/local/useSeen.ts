import { seasonId } from '../source/index.ts'
import type { LocalShown } from './room.ts'
import type { Card, Shown, View } from '@duck/contracts'
import { roomEnd } from '@duck/contracts/lines'
import { InLiveRoom } from './inLiveRoom.ts'
import { bundled } from '../source/pin.ts'
import { useContext, useEffect, useState } from 'react'
import { feelCounted } from './feel.ts'
import { keep, kept } from './keep.ts'
import { explainLine, lastLine } from './lines.ts'
import { ourTurret } from '../us.ts'

export function roomLine(view: { line: string; card: Card }, shown?: Shown) {
  if (!shown || shown.habit.id === ourTurret) return explainLine(view.line, view.card)
  return shown.coachReading ? roomEnd(view.card, shown) : lastLine(view.card, shown.habit, shown)
}

/** Every round this page has been shown, oldest first. The contract sends the newest one and the ones beside it, so the page remembers the rest. */
export function useSeen(view: View | null, name: string): Shown[] {
  const slot = name + '-' + (useContext(InLiveRoom) ? bundled : seasonId)
  const [previous, setPrevious] = useState(slot)
  const load = () => (kept<Shown[]>(slot) ?? []).map(feelCounted)
  const [seen, setSeen] = useState(load)
  if (previous !== slot) {
    setPrevious(slot)
    setSeen(load())
  }
  if (previous === slot && view?.phase === 'revealed') {
    const next: LocalShown[] = [...seen]
    for (const s of [view.before, view.control, view.now] as (LocalShown | null)[]) {
      if (!s) continue
      const i = next.findIndex(x => x.id === s.id)
      if (i < 0) next.push(s)
      // A repeated reveal must check the latest answers and salt against the original seal.
      else if (s === view.now || JSON.stringify(next[i]!.coachReading) !== JSON.stringify(s.coachReading)) next[i] = s
    }
    if (next.some((s, i) => s !== seen[i])) setSeen(next)
  }
  useEffect(() => { if (seen.length) keep(slot, seen) }, [seen, slot])
  if (view?.phase === 'finished') {
    // Older live rooms send only the line. Its round cannot be inferred from the cache.
    return 'roundId' in view ? seen.filter(s => s.id === view.roundId) : []
  }
  return seen
}

export const sawBefore = (now: Shown, seen: Shown[]) => seen.some((s) => s.id !== now.id && s.scene.id === now.scene.id && seen.indexOf(s) < seen.findIndex((x) => x.id === now.id))
