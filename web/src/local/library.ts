import type { Shown } from '@duck/contracts'
import { resultTitle, spotResult, summary } from '../reveal/say.ts'
import { keep } from './keep.ts'

const slot = 'duck-sentences'
type Tried = { id: string; room: string; date: string; wording: string; habit: string; map?: string; result: string; madeUp: boolean }
const label = (h: Shown['habit']) => [h.team, h.map, h.ability].join(', ')

// Only the opted-in format has a rows field. The tick and the data live together.
export function keepingSentences() {
  try { return Array.isArray(JSON.parse(localStorage.getItem(slot) ?? 'null')?.rows) }
  catch { return false }
}

function read(store: Storage, unreadable: unknown[]): Tried[] {
  const text = store?.getItem(slot)
  if (text == null) return []
  const data = JSON.parse(text)
  // The old local array was written without asking.
  if (store === localStorage && Array.isArray(data)) {
    store.removeItem(slot)
    return []
  }
  const rows = store === localStorage ? data.rows : data
  return rows.filter((r: Tried) => {
    if (r && [r.id, r.room, r.date, r.wording, r.habit, r.result].every(v => typeof v === 'string')
      && Number.isFinite(Date.parse(r.date)) && typeof r.madeUp === 'boolean') return true
    unreadable.push(r)
    return false
  })
}

function write(store: Storage, rows: unknown[]) {
  if (rows.length || store === localStorage) store.setItem(slot, JSON.stringify(store === localStorage ? { rows } : rows))
  else store.removeItem(slot)
}

export function sentences(unreadable: unknown[] = [], habit?: Shown['habit']): Tried[] | null {
  try {
    const rows = [...read(globalThis.localStorage, unreadable), ...read(globalThis.sessionStorage, unreadable)]
    // Older entries have only the full label.
    const here = habit ? rows.filter(r => r.map === undefined ? r.habit === label(habit) : r.map === habit.map) : rows
    return [...new Map(here.map(r => [r.id, r])).values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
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
  const unreadable: unknown[] = []
  const rows = sentences(unreadable)
  if (!rows) return false
  return change(() => {
    write(localStorage, [...rows, ...unreadable])
    sessionStorage.removeItem(slot)
  })
}

export function endVisit() {
  if (!keep(slot, null)) keep(slot, [])
}

function updateBoth(edit: (rows: Tried[]) => Tried[]) {
  return change(() => {
    for (const store of [globalThis.sessionStorage, globalThis.localStorage]) {
      const unreadable: unknown[] = []
      const rows = read(store, unreadable)
      const next = edit(rows)
      if (next.length !== rows.length || next.some((row, i) => row !== rows[i])) write(store, [...next, ...unreadable])
    }
  })
}

function sentenceResult(shown: Shown) {
  const spot = spotResult(shown)
  return spot.outline ? `${resultTitle(shown)} ${spot.word}` : summary(shown)
}

// Do not bring a deleted sentence back when the coach changes the reading.
export function reviseSentence(shown: Shown) {
  return updateBoth(rows => rows.map(row => row.id === shown.sealHash ? { ...row, result: sentenceResult(shown) } : row))
}

export function rememberSentence(room: string, shown: Shown, id = shown.sealHash) {
  const { habit, wording, sealedAt: date, scene } = shown
  const result = sentenceResult(shown)
  const row = { id, room, date, wording, habit: label(habit), map: habit.map, result, madeUp: scene.madeUp }
  return change(() => {
    const store = keepingSentences() ? localStorage : sessionStorage
    const unreadable: unknown[] = []
    const rest = read(store, unreadable).filter(r => r.id !== id)
    write(store, [row, ...rest, ...unreadable])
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
