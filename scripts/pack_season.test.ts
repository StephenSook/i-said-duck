import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { readSeason } from '../web/src/source/read.ts'

const names = ['world.json', 'places.json', 'scenes.json', 'habits.json', 'season/habits.json',
  'answers.json', 'weapons.json', 'tried.json', 'maps.json']
let root: string
let from: string
let to: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pack-season-'))
  from = join(root, 'input')
  to = join(root, 'v1')
  mkdirSync(join(from, 'season'), { recursive: true })
  for (const name of names) copyFileSync(join('content/made-up', name), join(from, name))
  change('places.json', places => ({ madeUp: true, places }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(root, { recursive: true, force: true })
})

function change(name: string, edit: (data: Record<string, unknown>) => unknown) {
  const path = join(from, name)
  writeFileSync(path, JSON.stringify(edit(JSON.parse(readFileSync(path, 'utf8')))))
}

function pack() {
  return spawnSync(process.execPath, ['--import', 'tsx', 'scripts/pack_season.ts', '--from', from, '--to', to],
    { encoding: 'utf8' })
}

test('packs the sample and serves its exact bytes to the site reader', async () => {
  const result = pack()
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  expect(result.stdout).toBe('Packed 9 files.\n')
  for (const name of names) expect(readFileSync(join(to, name))).toEqual(readFileSync(join(from, name)))
  vi.stubGlobal('location', { origin: 'https://example.test' })
  vi.stubGlobal('fetch', (url: URL) => new Response(readFileSync(join(to, url.pathname.slice('/solo/v1/'.length))), {
    headers: { 'Content-Type': 'application/json', 'X-Season-Version': 'v1' },
  }))
  const season = await readSeason('/solo/v1/', new AbortController())
  expect(season.content.madeUp).toBe(true)
  expect(season.data.ownTeam).toBeDefined()
})

test.each([
  ['missing file', 'answers.json', () => rmSync(join(from, 'answers.json'))],
  ['mixed flags', 'maps.json', () => change('maps.json', data => ({ ...data, madeUp: false }))],
  ['impossible count', 'habits.json', () => change('habits.json', data => {
    const [first, ...rest] = data.habits as { early: { rounds: number; hits: number } }[]
    return { ...data, habits: [{ ...first, early: { ...first!.early, hits: first!.early.rounds + 1 } }, ...rest] }
  })],
  ['file too large', 'tried.json is too large', () => writeFileSync(join(from, 'tried.json'), readFileSync(join(from, 'tried.json'), 'utf8') + ' '.repeat(2_000_001))],
  ['wrong shape', 'places.json', () => change('places.json', data => data.places)],
  ['wrong version', 'world.json', () => { to = join(root, 'bad version') }],
  ['unknown ownTeam', 'do not agree with each other', () => change('season/habits.json', data => ({ ...data, ownTeam: 'Made-up missing team' }))],
  ['inside repo', 'world.json', () => {
    // Use an internally consistent set of fictional values with its flags switched for this test.
    for (const name of names) change(name, data => JSON.parse(JSON.stringify(data).replaceAll('"madeUp":true', '"madeUp":false')))
    to = join(process.cwd(), 'v1')
  }],
] as const)('refuses %s', (_reason, name, fault) => {
  fault()
  const result = pack()
  expect(result.status).toBe(1)
  expect(result.stdout).toBe('')
  expect(result.stderr).toContain(name)
  expect(result.stderr.trim().split('\n')).toHaveLength(1)
  expect(result.stderr).not.toContain('Made-up missing team')
  expect(readdirSync(root)).toEqual(['input'])
})

test('preserves an existing output folder', () => {
  mkdirSync(to)
  writeFileSync(join(to, 'old.txt'), 'madeUp: true')
  const result = pack()
  expect(result.status).toBe(1)
  expect(readdirSync(to)).toEqual(['old.txt'])
  expect(readFileSync(join(to, 'old.txt'), 'utf8')).toBe('madeUp: true')
})
