// Back, Forward and reload bring back each step of a practice alone.
// The link names the round, the words and the step. It never holds an arrow, a key or a guess.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { Content } from '../content.ts'
import { keep, kept } from './keep.ts'
import { packRoom, unpackRoom, type PackedRoom } from './pack.ts'
import type { Room } from './room.ts'

export type Side = '' | 'compare' | 'last'
export type Step = { room: Room; side: Side }
export type StepLink = { round: string; words: string; step: string }
const MOST = 30
const slot = (id: string) => `duck-step-${id}`

export function stepName({ room, side }: Step): string {
  if (side) return side
  if (room.phase === 'writing') return room.shown.length ? 'reword' : ''
  return room.phase === 'drawing' ? 'draw' : room.phase === 'revealed' ? 'reveal' : 'card'
}
/** Empty on the first page, so the plain link stays plain. After the #, so the words never reach a server. */
export function linkOf(step: Step): string {
  const name = stepName(step)
  if (!name) return ''
  const words = step.room.now.wording || step.room.shown.at(-1)?.wording || ''
  return `#${new URLSearchParams({ round: step.room.now.sceneId, step: name, words })}`
}
export function readLink(hash: string): StepLink | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const [round, words] = [p.get('round'), p.get('words')?.trim().slice(0, 200)]
  return round && words ? { round, words, step: p.get('step') ?? 'draw' } : null
}

export function useSteps(content: Content, first: (link: StepLink | null, habitId: string | null) => Room) {
  const location = useLocation()
  const navigate = useNavigate()
  const id = (location.state as { step?: string } | null)?.step
  const steps = useRef(new Map<string, Step>())
  const link = useMemo(() => (id ? null : readLink(location.hash)), [id, location.hash])
  // The habit page links here with the habit to practise.
  const habitId = useMemo(() => (id ? null : new URLSearchParams(location.search).get('habit')), [id, location.search])
  const step = useMemo<Step>(() => {
    if (id) {
      const live = steps.current.get(id)
      if (live) return live
      const old = kept<{ room: PackedRoom; side: Side }>(slot(id))
      if (old?.room?.id && old.room.id !== 'practice' && Array.isArray(old.room.shown) && old.room.now) return { room: unpackRoom(old.room, content), side: old.side }
    }
    return { room: first(link, habitId), side: '' }
    // A new entry in the browser's history is a new step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])
  const go = useCallback((next: Step, how: 'push' | 'replace' = 'push') => {
    const name = crypto.randomUUID()
    steps.current.set(name, next)
    // The step this one replaces has left the history, so it must not push out one that Back can still reach.
    const gone = how === 'replace' ? id : undefined
    if (gone) keep(slot(gone), null)
    const prior = kept<unknown>('duck-steps')
    const list = [...(Array.isArray(prior) ? prior.filter((s): s is string => typeof s === 'string' && s !== gone) : []), name]
    for (const old of list.slice(0, -MOST)) keep(slot(old), null)
    keep('duck-steps', list.slice(-MOST))
    const saved = keep(slot(name), { room: packRoom(next.room), side: next.side })
    void navigate({ pathname: '/', hash: linkOf(next) }, { state: { step: name }, replace: how === 'replace' })
    return saved
  }, [navigate, id])
  // Once its round is open the habit leaves the address, so Back comes to this same page and not to a fresh one.
  useEffect(() => { if (!id && !link) go(step, 'replace') }, [id, link, go, step])
  return { step, link, go }
}
