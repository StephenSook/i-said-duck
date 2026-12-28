import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { readSeason } from '../web/src/source/read.ts'
import type { Documents } from '../web/src/source/fields.ts'
import { pushSeason } from './push_season.ts'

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
  ['a hidden field under a repeated key', 'world.json', () => {
    const file = join(from, 'world.json')
    const text = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))
    writeFileSync(file, text.replace('"size":', '"si\\u007ae":{"extra":true},"size":'))
  }],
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

test('data:push lists the nine files and their byte sizes only, without sending', () => {
  change('maps.json', d => ({ ...d, note: 'Made up: "café"' }))
  const command = JSON.parse(readFileSync('package.json', 'utf8')).scripts['data:push']
  expect(command).toBe('node --import tsx scripts/push_season.ts')
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/push_season.ts',
    '--dry-run', '--from', from, '--bucket', 'made-up'], { encoding: 'utf8' })
  expect(result.status).toBe(0)
  expect(result.stderr).toBe('')
  expect(result.stdout.trim().split('\n').sort()).toEqual([
    ...names.map(name => 'solo/input/' + name + ' ' + readFileSync(join(from, name)).length + ' bytes'),
    'Dry run complete. Nothing was sent.',
  ].sort())
})

test('only the checked bytes reach the sender, even if the files change', () => {
  const args = ['--from', from, '--bucket', 'made-up']
  const say = vi.fn()
  const run = vi.fn()
  expect(pushSeason([...args, '--dry-run'], { say, run })).toBe(0)
  expect(run).not.toHaveBeenCalled()
  const expected = new Map(names.map(name => ['made-up/solo/input/' + name, readFileSync(join(from, name))]))
  run.mockImplementationOnce(() => {
    for (const name of names) writeFileSync(join(from, name), '{}')
  })
  expect(pushSeason([...args, '--send'], { say, run })).toBe(0)
  expect(run).toHaveBeenCalledTimes(names.length)
  for (const [command, bytes] of run.mock.calls) {
    expect(command).toContain('--pipe')
    expect(command).toContain('--remote')
    const key = command[command.indexOf('put') + 1]
    expect(bytes.equals(expected.get(key))).toBe(true)
    expected.delete(key)
  }
  expect(expected.size).toBe(0)
})

test.each([
  ['top', () => change('maps.json', d => ({ ...d, extra: 'hidden-value' }))],
  ['player', () => change('scenes.json', d => {
    Object.assign((d[0] as Documents['scenes'][number]).scene.players[0]!, { extra: 'hidden-value' })
    return d
  })],
  ['route point', () => change('places.json', d => {
    Object.assign((d.places as Documents['places']['places'])['pond-1']![0]!.routeFrom[1][0]!, { extra: 'hidden-value' })
    return d
  })],
  ['spare file', () => writeFileSync(join(from, 'season', 'hidden-value.json'), '{}')],
  ['missing', () => rmSync(join(from, 'tried.json'))],
  ['different team', () => change('season/habits.json', d => ({ ...d, ownTeam: 'hidden-value' }))],
  ['leak in allowed text', () => change('maps.json', d => ({ ...d, note: 'hidden-value ' + String(2_700_001) }))],
  ['escaped room round', () => {
    const file = join(from, 'maps.json')
    change('maps.json', d => ({ ...d, note: 'pond-room-1' }))
    writeFileSync(file, readFileSync(file, 'utf8').replace('pond-room-1', 'pond-room-\\u0031'))
  }],
] as const)('both modes stop before the first send for %s', (_reason, fault) => {
  const say = vi.fn()
  const run = vi.fn()
  const args = ['--from', from, '--bucket', 'made-up']
  expect(pushSeason(['--dry-run', ...args], { say: vi.fn(), run })).toBe(0)
  fault()
  for (const mode of ['--dry-run', '--send']) {
    expect(pushSeason([mode, ...args], { say, run })).toBe(1)
  }
  expect(run).not.toHaveBeenCalled()
  expect(say).toHaveBeenCalledTimes(2)
  expect(JSON.stringify(say.mock.calls)).not.toMatch(/hidden-value|pond-room|bytes|\d{7}/)
})

test('a missing or unclear destination or mode cannot send', () => {
  const run = vi.fn()
  for (const options of [[], ['--send'], ['--send', '--bucket', '../other'], ['--bucket', 'made-up'],
    ['--send', '--dry-run', '--bucket', 'made-up']]) {
    expect(pushSeason(['--from', from, ...options], { run, say: vi.fn() })).toBe(1)
  }
  expect(run).not.toHaveBeenCalled()
})

test.each(['Paper_Boats-v2', 'paper-boats', 'v_Paper_Boats', 'series_' + String(2_700_001)])('a version folder called %s is refused, because its name becomes the public address', version => {
  const run = vi.fn()
  const say = vi.fn()
  const list = join(root, 'names.txt')
  writeFileSync(list, 'Paper Boats\n')
  const send = (folder: string) => pushSeason(['--from', folder, '--bucket', 'made-up', '--names', list, '--send'], { run, say })
  expect(send(from)).toBe(0)
  run.mockClear()
  cpSync(from, join(root, version), { recursive: true })
  expect(send(join(root, version))).toBe(1)
  expect(run).not.toHaveBeenCalled()
  expect(say).toHaveBeenLastCalledWith('Choose a neutral version name.')
})

test('a failed send stops the rest and keeps child output private', () => {
  const run = vi.fn(() => { throw Error('private') })
  const say = vi.fn()
  expect(pushSeason(['--from', from, '--bucket', 'made-up', '--send'], { run, say })).toBe(1)
  expect(run).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(say.mock.calls)).not.toContain('private')
})
