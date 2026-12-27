import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import list from './shots/shots.json' with { type: 'json' }

const folder = new URL('./shots/', import.meta.url)

/** What is wrong with one picture on file, or nothing. */
function fault(shot: { bytes: number; sha256: string }, data: Buffer | null) {
  if (!data?.length) return 'missing'
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP') return 'not a webp picture'
  if (data.length > 70_000) return 'too heavy'
  if (data.length !== shot.bytes || createHash('sha256').update(data).digest('hex') !== shot.sha256) return 'changed by hand'
  return null
}

it('has the three pictures the list names, taken from a made-up round, and no other', () => {
  expect(list.madeUp).toBe(true)
  expect(list.shots.map((s) => s.name)).toEqual(['alone', 'together', 'again'])
  expect(readdirSync(folder).sort()).toEqual(['again.webp', 'alone.webp', 'shots.json', 'together.webp'])
  for (const shot of list.shots) expect(fault(shot, readFileSync(new URL(`${shot.name}.webp`, folder))), shot.name).toBeNull()
})

it('sees a missing, a changed, a heavy and a wrong file', () => {
  const shot = list.shots[0]!
  const good = readFileSync(new URL(`${shot.name}.webp`, folder))
  const changed = Buffer.from(good)
  changed[changed.length - 1] = changed.at(-1)! ^ 1
  expect([null, changed, Buffer.concat([good, Buffer.alloc(70_000)]), Buffer.from('not a picture')].map((data) => fault(shot, data))).toEqual(['missing', 'changed by hand', 'too heavy', 'not a webp picture'])
})
