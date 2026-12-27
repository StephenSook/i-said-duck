import { expect, it } from 'vitest'
import { madeUp } from '../content.ts'
import { newRoom } from './room.ts'
import { linkOf, readLink, stepName } from './useSteps.ts'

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
