import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { firstLine } from './TimeStrip.tsx'

it('says "about" for the first attacker in real rounds only', () => {
  const { spot } = madeUp.scenes[0]!
  const answers = [{ seat: 1, path: [{ x: 0, y: 0 }, spot[0]!], leaveAt: 0, stamp: null, endLevel: 0 }] as never
  const shown = (real: boolean) => ({ answers, entryAt: 11, reading: { arrivals: [{ seat: 1, at: 5 }] } as never, scene: { ...madeUp.scenes[0]!.scene, madeUp: !real } })
  expect(firstLine(shown(false))).toContain('6 s before the first attacker goes in')
  expect(firstLine(shown(false))).not.toContain('about')
  expect(firstLine(shown(true))).toContain('about 6 s before the first attacker goes in')
})
