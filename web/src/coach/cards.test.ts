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

it('does not overwrite unreadable cards', () => {
  const setItem = vi.fn()
  vi.stubGlobal('localStorage', { getItem: () => '[{}]', setItem })
  expect(loadCards()).toBeNull()
  expect(saveCard(card)).toBe(false)
  expect(setItem).not.toHaveBeenCalled()
})
