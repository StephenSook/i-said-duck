import solo from '../../content/made-up/scenes.json' with { type: 'json' }
import world from '../../content/made-up/world.json' with { type: 'json' }
import { sceneFaults } from './scene-faults.ts'
import { MADE_UP, forRooms, type Rounds } from '../src/rounds.ts'
import { expect, it } from 'vitest'

it('a round from the public solo path never reaches a live room', () => {
  const mixed = { habits: [], scenes: [...MADE_UP.scenes, ...solo] } as unknown as Rounds
  expect(forRooms(mixed).scenes).toEqual(MADE_UP.scenes)
  const open = new Set(solo.map((s) => s.scene.id))
  expect(MADE_UP.scenes.filter((s) => open.has(s.scene.id))).toEqual([])
})
it('a phone cannot take a fixed number off the end of the round and get the entry', () => {
  expect(new Set(MADE_UP.scenes.map((s) => s.roundEndsAt - s.entryAt)).size).toBeGreaterThan(1)
})
it('every room round is whole, made up, and leads to a similar one', () => {
  expect(MADE_UP.scenes.length).toBeGreaterThan(1)
  for (const s of MADE_UP.scenes) expect(sceneFaults(s, MADE_UP, world), s.scene.id).toEqual([])
})
