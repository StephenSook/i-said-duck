import type { PackedRoom } from './snapshot.ts'

// Small notes kept in this tab only. Nothing here leaves the browser.
const memory = new Map<string, string>()
const brokenDrafts = new Map<string, string>()
const isDraft = (key: string) => /^duck-(words|draft|line)-/.test(key)
export const unsaved = (key: string) => memory.has(key) && memory.get(key) !== 'null'
export const hasUnsavedDraft = () => [...memory.keys()].some(key => isDraft(key) && unsaved(key))

/** Returns false when the browser would not save it, so the page can say so. It still works until the page closes. */
export function keep(key: string, value: unknown): boolean {
  const text = JSON.stringify(value)
  try {
    if (value === null) {
      sessionStorage.removeItem(key)
      if (isDraft(key)) sessionStorage.removeItem(key + '-damaged')
    } else {
      const original = brokenDrafts.get(key)
      if (original !== undefined) sessionStorage.setItem(key + '-damaged', original)
      sessionStorage.setItem(key, text)
    }
    brokenDrafts.delete(key)
    memory.delete(key)
    return true
  } catch {
    memory.set(key, text)
    return false
  }
}
export function kept<T>(key: string, damaged: T | null = null): T | null {
  let text = memory.get(key)
  try { text ??= sessionStorage.getItem(key) ?? undefined } catch { /* storage is off, so only the memory counts */ }
  if (text === undefined) return null
  try { return JSON.parse(text) as T ?? damaged } catch {
    if (isDraft(key)) brokenDrafts.set(key, text)
    return damaged
  }
}

/** Every note of this tab, also those the browser would not save. */
export function keptKeys() {
  const keys = new Set(memory.keys())
  try { for (const key of Object.keys(sessionStorage)) keys.add(key) } catch { /* storage is off */ }
  return keys
}

export function forgetMatching(pattern: RegExp) {
  for (const key of keptKeys()) if (pattern.test(key)) keep(key, null)
}

export function hasWork(room: PackedRoom, form: string) {
  if (room.now.answers?.length || room.shown?.length) return true
  const draft = kept<{ text?: string } | string>(`duck-words-${room.id}-${form}`)
  const words = typeof draft === 'string' ? draft : draft?.text
  return typeof words === 'string' && !!words.trim()
}

export function unfinishedTable() {
  const table = kept<{ room: PackedRoom; turn: { demo: boolean } }>('duck-together')
  const room = table?.room
  return !!room?.now && table?.turn?.demo === false && room.phase !== 'finished' && hasWork(room, room.now.id)
}

export const sentenceSlot = 'duck-sentences'
export function endVisit() {
  if (!keep(sentenceSlot, null)) keep(sentenceSlot, [])
  // Leave saved visits, live keys and the opt-in library alone.
  forgetMatching(/^duck-(together$|steps$|step-|words-|line-|draft-|seen-|table-|room-|coach-\w{5}$|visit-[\w-]{22}-draft-)/)
}
