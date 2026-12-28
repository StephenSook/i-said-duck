import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { newRoom } from './room.ts'
import { linkOf, readLink, saveStep, stepName } from './useSteps.ts'

const room = newRoom(madeUp)
it('the link holds the round, the words and the step, and comes back the same', () => {
  const step = { room: { ...room, phase: 'drawing' as const, now: { ...room.now, wording: 'Seat 2 & 3: go, now? 100%', salt: 'very-secret' } }, side: '' as const }
  const hash = linkOf(step)
  expect(readLink(hash)).toEqual({ round: room.now.sceneId, words: 'Seat 2 & 3: go, now? 100%', step: 'draw' })
  expect(hash).not.toContain('secret')
})
it('the first page has no link of its own, and a broken link opens the first page', () => {
  expect(linkOf({ room, side: '' })).toBe('')
  expect(stepName({ room, side: 'compare' })).toBe('compare')
  for (const hash of ['', '#', '#round=pond-1', '#words=x', '#round=pond-1&words=%20']) expect(readLink(hash)).toBeNull()
  expect(readLink(`#round=pond-1&words=${'a'.repeat(500)}`)!.words.length).toBe(200)
})

for (const retry of [true, false]) it(`a full store retries once and keeps Back, retry succeeds = ${retry}`, () => {
  const ids = Array.from({ length: 30 }, (_, i) => String(i))
  const store = new Map(ids.map(id => ['duck-step-' + id, id]))
  store.set('duck-steps', JSON.stringify(ids))
  let tries = 0
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => store.delete(key),
    setItem(key: string, text: string) {
      if (key === 'duck-step-new') {
        tries++
        if (store.has('duck-step-0') || !retry) throw new DOMException('full', 'QuotaExceededError')
      }
      store.set(key, text)
    },
  })
  try {
    expect(saveStep('new', { room, side: '' }, '29')).toBe(retry)
    expect(tries).toBe(2)
    expect(store.get('duck-step-29')).toBe('29')
    expect(store.has('duck-step-new')).toBe(retry)
    expect(JSON.parse(store.get('duck-steps')!)).toEqual(retry ? [...ids.slice(1), 'new'] : ids)
    if (!retry) expect(store.get('duck-step-0')).toBe('0')
  } finally { vi.unstubAllGlobals() }
})

it('retries a full index and protects the current step even when it is oldest', () => {
  const ids = ['back', 'old']
  const store = new Map([['duck-step-back', 'keep'], ['duck-step-old', 'remove'], ['duck-steps', JSON.stringify(ids)]])
  const writes: string[] = []
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => store.delete(key),
    setItem(key: string, text: string) {
      writes.push(key)
      if (key === 'duck-steps' && store.has('duck-step-old')) throw new DOMException('full', 'QuotaExceededError')
      store.set(key, text)
    },
  })
  try {
    expect(saveStep('new', { room, side: '' }, 'back')).toBe(true)
    expect(writes[0]).toBe('duck-step-new')
    expect(store.get('duck-step-back')).toBe('keep')
    expect(JSON.parse(store.get('duck-steps')!)).toEqual(['back', 'new'])
  } finally { vi.unstubAllGlobals() }
})
