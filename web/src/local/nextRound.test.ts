import { inRouter, page } from './recorded.testing.ts'
import { createElement } from 'react'
import { expect, it, vi } from 'vitest'
import type { Goal } from '@duck/contracts'
import { soloFiles } from '../habits/testing.ts'
import { seasonOf } from '../source/season.ts'
import { GOALS, readable } from '../ui/words.ts'
import { advance } from '../routes/Steps.tsx'
import { packRoom, unpackRoom } from './pack.ts'
import { linkOf, type Step } from './useSteps.ts'
import { practice, practiceMaps } from './courtyard.ts'
import { goalResult, spotName } from './lines.ts'
import { roundOf } from './setup.ts'
import { nextRound, practise } from './NextRound.tsx'
import { NextRound } from '../routes/After.tsx'
import { openingFor } from './opening.ts'
import { apply, newRoom, recordOf, SEATS, type Room } from './room.ts'

vi.mock('../ui/loops.ts', () => ({ usePaused: () => true, watchIdle: vi.fn() }))
await NextRound.first()

function reveal(id: string, how: Goal['how'], drone = false, content = practice(null, id)) {
  const room = newRoom(content, { sceneId: id, revealAfter: 0 })
  const { scene, spot } = recordOf(room)
  room.phase = 'drawing'
  room.now.wording = 'Check the spot.'
  room.now.goals = [GOALS.find(g => g.goal.how === how)!.goal]
  for (const seat of SEATS) {
    const { x, y, level } = scene.players.find(p => p.seat === seat)!
    const cast = drone && seat === 1
    const places = content.places[id]!
    const path = cast ? places.find(p => p.name.toLowerCase() === spotName(spot, places).toLowerCase())!.routeFrom[seat] : [{ x, y }]
    room.now.answers.push({ seat, roundId: room.now.id, path, endLevel: level, leaveAt: 0,
      ...(!cast && { hold: true }), stamp: cast ? { ability: 'Drone', at: 1 } : null })
  }
  const result = apply(room, 'coach', { type: 'reveal', roundId: room.now.id }, { now: 1 })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}

function finish(room: Room, leftOpen = false) {
  const result = apply(room, 'coach', { type: 'finish', roundId: room.now.id, leftOpen,
    who: '', withWhat: 'Move the turret.', when: '', skipIf: '' }, { now: 2 })
  if ('refused' in result) throw Error(result.refused.why)
  return result.room
}

it.each([
  ['court-3', 'clear-with-ability', 'pond-1'],
  ['pond-1', 'clear-with-ability', 'roof-1'],
  ['pond-3', 'go-around', 'roof-3'],
  ['court-1', 'ignore', 'court-2'],
  ['court-2', 'ignore', 'court-1'],
] as const)('matches the missed goal on %s without repeating it', (id, how, expected) => {
  const shown = reveal(id, how, how === 'ignore').shown[0]!
  expect(goalResult(shown).status).toBe('missed')
  const next = nextRound(shown)
  expect(next?.sceneId).toBe(expected)
  expect(next?.sceneId).not.toBe(id)
  expect(nextRound(shown)?.sceneId).toBe(expected)
  expect(openingFor(expected).goal.how).toBe(how)
})

it('keeps the original choice for a met, uncertain or ambiguous goal', () => {
  const met = reveal('court-1', 'ignore')
  expect(goalResult(met.shown[0]!).status).toBe('met')
  const metCard = page(finish(met))
  expect(metCard).toContain('Another team')
  expect(metCard).not.toContain('Try a new round')
  const room = reveal('court-3', 'clear-with-ability')
  const shown = room.shown[0]!
  expect(nextRound({ ...shown, goals: GOALS.map(g => g.goal).slice(0, 2) })).toBeUndefined()
  expect(nextRound({ ...shown, answers: [] })).toBeUndefined()
  expect(nextRound({ ...shown, coachReading: 'unsure' })).toBeUndefined()
  shown.reading.sure = false
  expect(goalResult(shown).status).toBe('uncertain')
  const card = page(finish(room))
  expect(card).toContain('Another team')
  expect(card).not.toContain('Try a new round')
})

it.each(GOALS)('offers both choices after missing "$say" on every solo map', ({ goal, say }) => {
  const rounds = practiceMaps.flatMap(c => c.scenes.filter(r => r.use === 'solo'))
  expect(rounds).toHaveLength(12)
  const offered = rounds.filter(({ scene }) => {
    expect(scene.madeUp).toBe(true)
    const room = finish(reveal(scene.id, goal.how, goal.how === 'ignore'), true)
    expect(goalResult(room.shown[0]!).status, scene.id).toBe('missed')
    expect(room.card!.leftOpen).toBe(!scene.id.startsWith('court-'))
    const card = page(room)
    expect(card).toContain('Another team')
    return card.includes('Try a new round') && card.indexOf('Try a new round') < card.indexOf('Another team')
  })
  console.log(say, offered.length, 'of', rounds.length, 'made-up rounds')
  expect(offered.map(r => r.scene.id)).toEqual(rounds.map(r => r.scene.id))
})

it.each([true, false])('takes only this season\'s rounds and goals (madeUp %s)', async madeUp => {
  const files = soloFiles(true)
  files.scenes.find(r => r.scene.id === 'roof-2')!.goal = 'ignore'
  const selected = seasonOf(madeUp ? files : JSON.parse(JSON.stringify(files).replaceAll('"madeUp":true', '"madeUp":false')))
  vi.resetModules()
  vi.doMock('../source/index.ts', () => ({ selected }))
  try {
    const { nextRound, NextRound } = await import('./NextRound.tsx')
    const miss = (how: Goal['how']) => finish(reveal('pond-1', how, how === 'ignore', selected.content), true)
    const offer = (room: Room) => inRouter(createElement(NextRound, { room, tell: vi.fn() }))
    const room = miss('clear-with-ability')
    const clear = nextRound(room.shown[0]!)
    expect(clear?.content).toBe(selected.examples[1])
    expect(clear?.sceneId).toBe('roof-1')
    expect(offer(room)).toContain('Try a new round')
    expect(offer(finish(reveal('pond-1', 'clear-with-ability'), true))).toBe('')
    expect(nextRound(miss('ignore').shown[0]!)?.sceneId).toBe('roof-2')
    expect(offer(miss('go-around'))).toBe('')
  } finally {
    vi.doUnmock('../source/index.ts')
  }
})

it.each(['clear-with-ability', 'go-around', 'ignore'] as const)('opens a blank pad for %s with its count and dates on reload', async how => {
  const room = finish(reveal('court-1', how, how === 'ignore'))
  room.passing = true
  expect(page(room)).toContain('Try a new round')
  const next = nextRound(room.shown[0]!)!
  const start = practise(next, room.passing)
  let step: Step = start.step
  await advance('coach', start.seal, {
    step, link: null, go: s => { step = s }, entry: () => 'card',
    setWaiting: () => {}, setFault: why => { throw Error(why) }, failed: 'Loading failed',
  })
  expect(linkOf(step)).toContain(`round=${next.sceneId}&step=draw`)
  const restored = unpackRoom(packRoom(step.room), practice(null, next.sceneId))
  expect(restored.id).not.toBe(room.id)
  expect(restored.passing).toBe(true)
  expect(restored.now.answers).toEqual([])
  expect(restored.now.goals).toEqual(room.now.goals)
  expect(restored.now.sealHash).toBeTruthy()
  const pad = page(restored)
  expect(pad).toContain('Lock my arrow')
  expect(pad).toContain(readable(roundOf(restored).notes.text))
  expect(pad).not.toMatch(/out of date|later matches|answers you would|data-arrow=/i)
})
