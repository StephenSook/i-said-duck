import type { Shown } from '@duck/contracts'
import { countPlans, spotResult } from '../reveal/say.ts'

const slot = 'duck-sentences'
type Tried = { id: string; room: string; date: string; wording: string; habit: string; result: string; madeUp: boolean }

export function sentences(): Tried[] | null {
  try {
    const rows = JSON.parse(localStorage.getItem(slot) ?? '[]')
    return rows.filter((r: Tried) => r && [r.id, r.room, r.date, r.wording, r.habit, r.result].every(v => typeof v === 'string')
      && Number.isFinite(Date.parse(r.date)) && typeof r.madeUp === 'boolean')
  } catch { return null }
}

function change(edit: (rows: Tried[]) => Tried[]) {
  try {
    const rows = edit(sentences() ?? [])
    if (rows.length) localStorage.setItem(slot, JSON.stringify(rows))
    else localStorage.removeItem(slot)
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(slot))
    return true
  } catch { return false }
}

export function rememberSentence(room: string, shown: Shown, id = shown.sealHash) {
  const { habit, wording, sealedAt: date, scene } = shown
  const spot = spotResult(shown)
  const result = [countPlans(shown.reading), spot.outline ? spot.word : spot.line].filter(Boolean).join(' ')
  const row = { id, room, date, wording, habit: [habit.team, habit.map, habit.ability].join(', '), result, madeUp: scene.madeUp }
  return change(rows => rows.some(r => r.id === id) ? rows : [row, ...rows].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)))
}

// A room has its own id until the coach saves it. Only the public session id replaces it.
export const savedSentences = (room: string, id: string) => change(rows => rows.map(r => r.room === room ? { ...r, room: id } : r))
export const forgetSession = (id: string) => change(rows => rows.filter(r => r.room !== id))
export const forgetSentence = (id?: string) => change(rows => id === undefined ? [] : rows.filter(r => r.id !== id))

export function watchSentences(refresh: () => void) {
  window.addEventListener(slot, refresh)
  window.addEventListener('storage', refresh)
  return () => {
    window.removeEventListener(slot, refresh)
    window.removeEventListener('storage', refresh)
  }
}

export const localDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
