import { afterEach, expect, it, vi } from 'vitest'
import { keep, kept } from './keep.ts'

afterEach(() => vi.unstubAllGlobals())

it.each(['duck-words-made-up', 'duck-draft-made-up'])('protects unreadable data in %s until the backup works', key => {
  const data = new Map([[key, '{broken']])
  let full = true
  vi.stubGlobal('sessionStorage', {
    getItem: (name: string) => data.get(name) ?? null,
    setItem(name: string, value: string) {
      if (full && name !== key) throw Error('full')
      data.set(name, value)
    },
    removeItem: (name: string) => data.delete(name),
  })
  expect(kept(key)).toBeNull()
  const draft = { madeUp: true, text: 'Wait', picked: [1] }
  expect(keep(key, draft)).toBe(false)
  expect(data.get(key)).toBe('{broken')
  expect(kept(key)).toEqual(draft)
  full = false
  const last = { ...draft, text: 'Wait here.' }
  expect(keep(key, last)).toBe(true)
  expect(data.get(key)).toBe(JSON.stringify(last))
  expect([...data.values()]).toContain('{broken')
  expect(keep(key, null)).toBe(true)
  expect(data.size).toBe(0)
})
