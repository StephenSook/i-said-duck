// Back, Forward and reload bring back each step of a practice alone.
// The link names the round, the words and the step. It never holds an arrow, a key or a guess.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { Draft } from '@duck/contracts'
import { parseDraft } from '@duck/contracts/parse'
import { madeUp, type Content } from '../content.ts'
import { keep, kept } from './keep.ts'
import { endVisit } from './library.ts'
import { packRoom, unpackRoom, type PackedRoom } from './pack.ts'
import type { Room } from './room.ts'

export type Side = '' | 'compare' | 'last'
export type Step = { room: Room; side: Side; mine?: Draft | null; restarted?: boolean }
export type StepLink = { round: string; words: string; step: string }
const MOST = 30
const slot = (id: string) => `duck-step-${id}`
function savedSteps(): string[] {
  const names = kept<unknown>('duck-steps')
  return Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : []
}

// Back can point anywhere in the list. Never evict the current step to make room.
export function saveStep(name: string, next: Step, current?: string, replace = false): boolean {
  const ids = savedSteps()
  const text = JSON.stringify({ room: packRoom(next.room), side: next.side, mine: next.mine })
  const key = slot(name)
  const save = (evicted?: string) => {
    const list = ids.filter(id => id !== evicted && !(replace && id === current))
    if (list.length >= MOST) list.splice(list.findIndex(id => id !== current), 1)
    list.push(name)
    sessionStorage.setItem(key, text)
    sessionStorage.setItem('duck-steps', JSON.stringify(list))
    for (const id of ids) if (!list.includes(id)) keep(slot(id), null)
    return true
  }
  try {
    return save()
  } catch (error) {
    keep(key, null)
    if (!(error instanceof Error) || error.name !== 'QuotaExceededError') return false
  }
  // Either write can hit the quota. Keep a copy until both writes succeed.
  const old = ids.find(id => id !== current)
  let backup: string | null = null
  try {
    if (old) {
      backup = sessionStorage.getItem(slot(old))
      sessionStorage.removeItem(slot(old))
    }
    return save(old)
  } catch {
    keep(key, null)
    if (old && backup !== null) {
      try { sessionStorage.setItem(slot(old), backup) } catch { return false }
    }
    return false
  }
}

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

declare global {
  interface Window { duckDraft?: { id: string; text?: string; picked: number[] } }
}

// The loader and the app have separate module memory even in the same document.
const draft = typeof window === 'undefined' ? undefined : window.duckDraft
if (draft) {
  keep(`duck-words-${draft.id}-start`, { text: draft.text, picked: draft.picked })
}
// Chromium can copy history state when someone enters the same address again.
// Only a reload or a history traversal should resume that first form.
const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
const copiedStep = draft || (navigation?.type === 'navigate' && location.pathname === '/' && !location.hash)
  ? (history.state as { usr?: { step?: string } } | null)?.usr?.step : undefined

export function useSteps(content: (habit: string) => Content, first: (link: StepLink | null, habitId: string | null) => Room) {
  const location = useLocation()
  const navigate = useNavigate()
  const { step: entry, fresh } = (location.state as { step?: string; fresh?: boolean } | null) ?? {}
  const id = entry === copiedStep ? undefined : entry
  const [opening] = useState(() => window.duckDraft ? { id: window.duckDraft.id, key: location.key } : null)
  const steps = useRef(new Map<string, Step>())
  // The logo hands this tab to a new person. Back inside a practice keeps both copies.
  useLayoutEffect(() => {
    if (!fresh) return
    endVisit()
    steps.current.clear()
    for (const name of savedSteps()) keep(slot(name), null)
    keep('duck-steps', null)
  }, [fresh, location.key])
  const writing = opening?.key === location.key
  const link = useMemo(() => (id || writing ? null : readLink(location.hash)), [id, writing, location.hash])
  // The habit page links here with the habit to practise.
  const habitId = new URLSearchParams(location.search).get('habit')
  const step = useMemo<Step>(() => {
    if (id) {
      const round = readLink(location.hash)?.round
      const matches = (room: PackedRoom | Room) => (!habitId || room.habitId === habitId) && (!round || room.now?.sceneId === round)
      const live = steps.current.get(id)
      if (live && matches(live.room)) return live
      const old = kept<{ room: PackedRoom; side: Side; mine?: Draft | null }>(slot(id))
      if (old?.room?.id && old.room.id !== 'practice' && matches(old.room)) {
        try {
          const room = unpackRoom(old.room, content(old.room.habitId))
          const mine = old.mine && parseDraft(old.mine, 'mine')
          if (mine && !mine.path.length) throw Error('Missing path')
          return { room, side: room.redo && old.room.phase === 'finished' ? 'last' : old.side, mine }
        }
        catch { /* Fall through to a fresh practice, just as for an expired entry. */ }
      }
    }
    const room = first(link, habitId)
    if (writing) room.id = opening.id
    return { room, side: '', restarted: !!id }
    // A new entry in the browser's history is a new step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])
  // On a slow phone the old page still takes a press while the next one is drawn. A page can be left only once.
  const left = useRef<{ saved: boolean } | null>(null)
  useLayoutEffect(() => { left.current = null }, [location.key])
  const go = useCallback((next: Step, how: 'push' | 'replace' | 'initial' = 'push') => {
    if (left.current) return left.current.saved
    const name = crypto.randomUUID()
    steps.current.set(name, next)
    const saved = saveStep(name, next, id, how === 'replace')
    if (how === 'push') left.current = { saved }
    const search = next.room.content.world.name === madeUp.world.name ? '' : '?habit=' + encodeURIComponent(next.room.habitId)
    // Keep the existing router key and scroll position. Going to the same address
    // again just to remember the draft makes the phone draw the opening twice.
    if (how === 'initial' && window.location.pathname === '/' && window.location.search === search && !window.location.hash) {
      history.replaceState({ ...history.state, usr: { step: name } }, '')
    } else {
      void navigate({ pathname: location.pathname, search, hash: linkOf(next) }, { state: { step: name }, replace: how !== 'push' })
    }
    return saved
  }, [navigate, id, location.pathname])
  // Give the initial form a history entry too, so Back and reload retain its draft.
  // Replace an expired entry once. Only the in-memory step carries the notice.
  useEffect(() => {
    const expired = id && step.restarted && !steps.current.has(id)
    if (!id && !link) delete window.duckDraft
    if (!id && !link) go(step, 'initial')
    else if (expired) go(step, 'replace')
  }, [id, link, go, step])
  return { step, link, go }
}
