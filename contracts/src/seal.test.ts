import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { sealBytes } from './seal.ts'
import type { Goal } from './types.ts'

type Case = { about: string; room: string; round: string; wording: string; goals: Goal[]; salt: string; hex: string }
const file = JSON.parse(readFileSync(new URL('../fixtures/seal.json', import.meta.url), 'utf8')) as { madeUp: boolean; cases: Case[] }

it('the shared file says it is made up', () => expect([file.madeUp, file.cases.length]).toEqual([true, 3]))
it.each(file.cases)('sealBytes gives the same bytes as Rust: $about', (c) => {
  expect(Buffer.from(sealBytes(c.room, c.round, c.wording, c.goals, c.salt)).toString('hex')).toBe(c.hex)
})
