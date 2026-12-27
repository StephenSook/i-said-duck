import { describe, expect, it } from 'vitest'
import { slice } from './count.ts'
import { box, habit } from './fake.ts'
import { roundExamples } from './say.ts'

describe('round examples', () => {
  const make = (boxes: ReturnType<typeof box>[], when = '') =>
    slice(habit([], [], { boxes }), { patch: '', weapon: '', comp: '', when })

  it.each([0, 1, 2, 3])('shows %i available hits', (n) => {
    const hits = Array.from({ length: n }, (_, i) => box({ roundNumber: i + 1 }))
    expect(roundExamples(make([...hits, box({ hit: false })]))).toHaveLength(n)
  })

  it('takes the newest rounds from different matches first, then fills from the same match', () => {
    const old = box()
    const middle = box({ match: 'M2', date: '2031-03-02' })
    const newest = box({ match: 'M3', date: '2031-03-03', roundNumber: 2 })
    const repeat = box({ ...newest, roundNumber: 1 })
    expect(roundExamples(make([old, repeat, middle, newest]))).toEqual(make([newest, middle, old]))
    expect(roundExamples(make([repeat, middle, newest]))).toEqual(make([newest, middle, repeat]))
  })

  it('skips missing data and respects the round time filter', () => {
    const valid = box()
    expect(roundExamples(make([
      valid, box({ date: null }), box({ opponent: null }), box({ roundNumber: null }),
      box({ roundNumber: 2, window: 'after' }),
    ], 'buy'))).toEqual(make([valid]))
  })
})
