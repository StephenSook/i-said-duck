// Back, Forward and reload bring back each step of a practice alone.
// The link includes the marked goals, never an arrow, a key or a guess.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { Draft, Goal } from '@duck/contracts'
import { GOALS } from '../ui/words.ts'
import { madeUp } from '../content.ts'
import { withoutFeel } from './feel.ts'
import { endVisit, hasWork, keep, kept, unfinishedTable } from './keep.ts'
import { openingFor } from './opening.ts'
import { packRoom, type PackedRoom } from './snapshot.ts'
import type { Room } from './room.ts'

export type Side = '' | 'compare' | 'last'
export type Step = { room: Room; side: Side; mine?: Draft | null; restarted?: boolean; saved?: boolean }
export type StepLink = { round: string; words: string; step: string; goals: Goal[]; run?: string; prior?: string[] }
const MOST = 30
const slot = (id: string) => `duck-step-${id}`
type StoredStep = { room: PackedRoom; side: Side; mine?: Draft | null }
export const storedStep = (id: string) => kept<StoredStep>(slot(id))
function savedSteps(): string[] {
  const names = kept<unknown>('duck-steps')
  return Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : []
}

function openPractice(ignore?: (room: PackedRoom) => boolean) {
  const visited = new Set<string>()
  for (const id of savedSteps().reverse()) {
    const room = storedStep(id)?.room
    if (!room?.id || visited.has(room.id)) continue
    if (room.phase !== 'finished' && !ignore?.(room)) return { step: id, habit: room.habitId }
    visited.add(room.id)
  }
}

export const hasOpenPractice = (ignore?: (room: PackedRoom) => boolean) => !!openPractice(ignore)
export const unfinishedPass = () => openPractice(room => !room.passing || !room.now || !hasWork(room, 'start'))

export function roundQuestion(to: string, here: string) {
  const [address, hash] = to.split('#')
  const [path, query] = address!.split('?')
  if (path !== '/' && path !== '/together') return null
  if (path === '/' && (hash === 'tour' || new URLSearchParams(query).has('example'))) return null
  const table = unfinishedTable()
  const pass = path === '/' && (!table || here === '/') ? unfinishedPass() : undefined
  return pass || table ? { to, pass } : null
}

// Back can still open an earlier drawing pad. Forget the choices there too.
function clearPads(room: Room, ids: string[], steps?: Map<string, Step>) {
  for (const id of new Set([...ids, ...steps?.keys() ?? []])) {
    const live = steps?.get(id)
    const old = live ?? storedStep(id)
    if (old?.room?.id !== room.id || old.room.phase !== 'drawing') continue
    const { now } = old.room
    if (!room.shown.some(s => s.id === now?.id && s.sealHash === now.sealHash) ||
      !Array.isArray(now.reasons) || !now.reasons.some(r => r?.reason?.feel)) continue
    const clean = { ...now, feelGone: true, reasons: withoutFeel(now.reasons) }
    if (live) steps?.set(id, { ...live, room: { ...live.room, now: clean } })
    if (ids.includes(id)) {
      const packed = live ? packRoom(live.room) : old.room
      keep(slot(id), { room: { ...packed, now: { ...clean, guesses: [] } }, side: old.side, mine: old.mine })
    }
  }
}

// Back can point anywhere in the list. Never evict the current step to make room.
export function saveStep(name: string, next: Step, current?: string, replace = false, steps?: Map<string, Step>): boolean {
  let ids = savedSteps()
  if (next.room.phase === 'revealed' && !next.side) clearPads(next.room, ids, steps)
  // Browser replace keeps Forward. Retire dependent steps even if the new save fails.
  if (replace && current) {
    const live = steps ? [...steps.keys()] : []
    const after = (list: string[]) => list.slice(list.indexOf(current) + 1)
    const later = new Set([...after(live), ...(ids.includes(current) ? after(ids) : [])])
    for (const id of later) {
      if ((steps?.get(id) ?? storedStep(id))?.room?.id !== next.room.id) continue
      keep(slot(id), null)
      steps?.delete(id)
      ids = ids.filter(key => key !== id)
    }
    steps?.delete(current)
  }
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
  const { now, shown } = step.room
  const round = now.wording ? now : shown.at(-1) ?? now
  const params = new URLSearchParams({ round: now.sceneId, step: name, words: round.wording })
  const run = now.recordingId ?? step.room.recordings?.[round.id]?.id
  if (run) params.set('run', run)
  const prior = now.prior ?? shown.filter(s => s.id !== round.id).map(s => step.room.recordings?.[s.id]?.key)
  if (prior.every(Boolean)) for (const key of prior) params.append('prior', key!)
  const goals = round.goals.map(g => g.how).join(',')
  if (goals && goals !== openingFor(now.sceneId).goal.how) params.set('goals', goals)
  return '#' + params
}
export function readLink(hash: string): StepLink | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const [round, words] = [p.get('round'), p.get('words')?.trim().slice(0, 200)]
  if (!round || !words) return null
  const marked = p.get('goals')?.split(',')
  const goals = GOALS.flatMap(({ goal }) => marked?.includes(goal.how) ? [goal] : [])
  const run = p.get('run')
  const prior = p.getAll('prior')
  return { round, words, ...(run ? { run } : {}), ...(prior.length && { prior }), step: p.get('step') ?? 'draw', goals: goals.length ? goals : [openingFor(round).goal] }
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

export const stepId = (state: { step?: string } | null) => state?.step === copiedStep ? undefined : state?.step

export function useSteps(
  steps: Map<string, Step>,
  restore: (room: PackedRoom, mine?: Draft | null) => Pick<Step, 'room' | 'mine'>,
  first: (link: StepLink | null, habitId: string | null) => Room,
  old: StoredStep | null,
) {
  const location = useLocation()
  const navigate = useNavigate()
  const fresh = location.state?.fresh
  const [opening] = useState(() => window.duckDraft ? { id: window.duckDraft.id, key: location.key, hash: location.hash } : null)
  // The logo hands this tab to a new person. Back inside a practice keeps both copies.
  useLayoutEffect(() => {
    if (!fresh) return
    endVisit()
    steps.clear()
  }, [fresh, location.key, steps])
  const writing = opening?.key === location.key && opening.hash === location.hash
  const id = writing ? undefined : stepId(location.state)
  const link = useMemo(() => (id || writing ? null : readLink(location.hash)), [id, writing, location.hash])
  // The habit page links here with the habit to practise.
  const habitId = new URLSearchParams(location.search).get('habit')
  const step = useMemo<Step>(() => {
    if (id) {
      const round = readLink(location.hash)?.round
      const matches = (room: PackedRoom | Room) => (!habitId || room.habitId === habitId) && (!round || room.now?.sceneId === round)
      const live = steps.get(id)
      if (live && matches(live.room)) return live
      if (old?.room?.id && old.room.id !== 'practice' && matches(old.room)) {
        try {
          const { room, mine } = restore(old.room, old.mine)
          return { room, side: room.redo && old.room.phase === 'finished' ? 'last' : old.side, mine }
        }
        catch { /* Fall through to a fresh practice, just as for an expired entry. */ }
      }
    }
    const room = first(link, habitId)
    if (writing) room.id = opening.id
    return { room, side: '', restarted: !!id }
    // A new entry in the browser's history is a new step. A shared link pasted into an open tab has no key of its own, so the link counts too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, link])
  useEffect(() => {
    if (!id || !old || step.restarted || !step.room.shown.length || steps.has(id)) return
    clearPads(step.room, savedSteps(), steps)
    keep(slot(id), { room: packRoom(step.room), side: step.side, mine: step.mine })
  }, [id, old, step, steps])
  // On a slow phone the old page still takes a press while the next one is drawn. A page can be left only once.
  const left = useRef(false)
  useLayoutEffect(() => { left.current = false }, [location.key])
  const go = useCallback((next: Step, how: 'push' | 'replace' | 'initial' = 'push') => {
    if (left.current) return
    const name = crypto.randomUUID()
    const saved = saveStep(name, next, id, how === 'replace', steps)
    steps.set(name, { ...next, saved })
    if (how === 'push') left.current = true
    const search = new URLSearchParams(location.search).has('recording') ? location.search
      : next.room.content.world.name === madeUp.world.name ? '' : '?habit=' + encodeURIComponent(next.room.habitId)
    // Keep the existing router key and scroll position. Going to the same address
    // again just to remember the draft makes the phone draw the opening twice.
    if (saved && how === 'initial' && window.location.pathname === '/' && window.location.search === search && !window.location.hash) {
      history.replaceState({ ...history.state, usr: { step: name } }, '')
    } else {
      void navigate({ pathname: location.pathname, search, hash: linkOf(next) }, { state: { step: name }, replace: how !== 'push' })
    }
  }, [navigate, id, location.pathname, location.search, steps])
  // Give the initial form a history entry too, so Back and reload retain its draft.
  // Replace an expired entry once. Only the in-memory step carries the notice.
  useEffect(() => {
    const expired = id && step.restarted && !steps.has(id)
    if (!id && !link) delete window.duckDraft
    if (!id && !link) go(step, 'initial')
    else if (expired) go(step, 'replace')
  }, [id, link, go, step, steps])
  return { step, link, go }
}
