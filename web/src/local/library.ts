import type { Shown } from '@duck/contracts'
import { countPlans, spotResult } from '../reveal/say.ts'
import { keep } from './keep.ts'

const slot = 'duck-sentences'
type Tried = { id: string; room: string; date: string; wording: string; habit: string; result: string; madeUp: boolean }

// Only the opted-in format has a rows field. The tick and the data live together.
export function keepingSentences() {
  try { return Array.isArray(JSON.parse(localStorage.getItem(slot) ?? 'null')?.rows) }
  catch { return false }
}

function read(store: Storage): Tried[] {
  const text = store?.getItem(slot)
  if (!text) return []
  const data = JSON.parse(text)
  // The old local array was written without asking.
  if (store === localStorage && Array.isArray(data)) {
    store.removeItem(slot)
    return []
  }
  const rows = store === localStorage ? data.rows : data
  return rows.filter((r: Tried) => r && [r.id, r.room, r.date, r.wording, r.habit, r.result].every(v => typeof v === 'string')
    && Number.isFinite(Date.parse(r.date)) && typeof r.madeUp === 'boolean')
}

function write(store: Storage, rows: Tried[]) {
  if (rows.length || store === localStorage) store.setItem(slot, JSON.stringify(store === localStorage ? { rows } : rows))
  else store.removeItem(slot)
}

export function sentences(): Tried[] | null {
  try {
    const rows = [...read(globalThis.localStorage), ...read(globalThis.sessionStorage)]
    return [...new Map(rows.map(r => [r.id, r])).values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  } catch { return null }
}

function change(edit: () => void) {
  try {
    edit()
    return true
  } catch { return false }
  finally {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(slot))
  }
}

export function keepSentences(on: boolean) {
  if (!on) return change(() => {
    localStorage.removeItem(slot)
    sessionStorage.removeItem(slot)
  })
  const rows = sentences()
  if (!rows) return false
  return change(() => {
    localStorage.setItem(slot, JSON.stringify({ rows }))
    sessionStorage.removeItem(slot)
  })
}

export function endVisit() {
  if (!keep(slot, null)) keep(slot, [])
}

function updateBoth(edit: (rows: Tried[]) => Tried[]) {
  return change(() => {
    for (const store of [globalThis.sessionStorage, globalThis.localStorage]) {
      const rows = read(store)
      const next = edit(rows)
      if (next.length !== rows.length || next.some((row, i) => row !== rows[i])) write(store, next)
    }
  })
}

export function rememberSentence(room: string, shown: Shown, id = shown.sealHash) {
  const { habit, wording, sealedAt: date, scene } = shown
  const spot = spotResult(shown)
  const result = [countPlans(shown.reading), spot.outline ? spot.word : spot.line].filter(Boolean).join(' ')
  const row = { id, room, date, wording, habit: [habit.team, habit.map, habit.ability].join(', '), result, madeUp: scene.madeUp }
  return change(() => {
    const store = keepingSentences() ? localStorage : sessionStorage
    write(store, [row, ...read(store).filter(r => r.id !== id)])
  })
}

// A room has its own id until the coach saves it. Only the public session id replaces it.
export const savedSentences = (room: string, id: string) => updateBoth(rows => rows.map(r => r.room === room ? { ...r, room: id } : r))
export const forgetSession = (id: string, room: string | null) => updateBoth(rows => rows.filter(r => r.room !== id && r.room !== room))
export const forgetSentence = (id?: string) => id === undefined ? keepSentences(false) : updateBoth(rows => rows.filter(r => r.id !== id))

export function watchSentences(refresh: () => void) {
  window.addEventListener(slot, refresh)
  window.addEventListener('storage', refresh)
  return () => {
    window.removeEventListener(slot, refresh)
    window.removeEventListener('storage', refresh)
  }
}

export const localDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
