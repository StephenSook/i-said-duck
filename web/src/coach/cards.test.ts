import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { cardFor, markText, loadCards, saveCard } from './cards.ts'

const habit = sample.habits[0]!
const card = { ...cardFor({ habit, sealHash: 'first', scene: sample.scenes[0]!.scene }, 'Wait for the signal.'), saved: new Date().toISOString() }
afterEach(() => vi.unstubAllGlobals())

it('keeps one dated team line per card, without the player rows', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k), setItem: (k: string, v: string) => store.set(k, v) })
  expect(loadCards()).toEqual([])
  const marked = { ...card, mark: 'Could not tell' as const, marked: new Date().toISOString() }
  expect(saveCard(marked)).toBe(true)
  expect(loadCards()).toEqual([marked])
  expect(markText(loadCards()![0])).toContain('Could not tell')
  expect([...store.values()].join('')).not.toMatch(/players|answers|seat|arrow|reason|path|stamp|token/i)
  expect(saveCard({ ...marked, mark: 'Saw it' })).toBe(true)
  expect(loadCards()).toEqual([{ ...marked, mark: 'Saw it' }])
  expect(saveCard({ ...card, id: 'second' })).toBe(true)
  expect(loadCards()).toHaveLength(2)
  expect(saveCard(card, true)).toBe(true)
  expect(loadCards()!.map(c => c.id)).toEqual(['second'])
})

it('keeps the job separate from the old dated mark and copies either one', () => {
  const old = { ...card, mark: 'Saw it' as const, marked: card.saved }
  let rows = JSON.stringify([old])
  vi.stubGlobal('localStorage', { getItem: () => rows, setItem: (_: string, value: string) => { rows = value } })
  expect(loadCards()).toEqual([old])
  expect(saveCard({ ...old, job: 'Partly' })).toBe(true)
  expect(markText(loadCards()![0])).toMatch(/Saw it, .*Coach marked the job partly done\./)
  expect(saveCard({ ...card, job: 'Not done' })).toBe(true)
  expect(markText(loadCards()![0])).toBe('\nAfter the match. Coach marked the job not done.')
  expect(saveCard(card)).toBe(true)
  expect(markText(loadCards()![0])).toBe('')
  rows = JSON.stringify([{ ...old, job: 'unknown' }])
  expect(loadCards()).toBeNull()
})

it('does not overwrite unreadable cards', () => {
  const setItem = vi.fn()
  vi.stubGlobal('localStorage', { getItem: () => '[{}]', setItem })
  expect(loadCards()).toBeNull()
  expect(saveCard(card)).toBe(false)
  expect(setItem).not.toHaveBeenCalled()
})
