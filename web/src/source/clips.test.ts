import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { soloFiles } from '../habits/testing.ts'
import { MATCH_ENDS } from './matchEnd.ts'
import { names, readSeason } from './read.ts'
import type { Clips } from './clips.ts'

const address = '/solo/paper/'
const url = 'https://duck.test' + address + 'season/clips.json'
beforeEach(() => {
  vi.useFakeTimers({ now: MATCH_ENDS - 1000, toFake: ['Date'] })
  vi.stubGlobal('location', { origin: 'https://duck.test' })
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

function standIn(madeUp: boolean, supports = true, indexed = true) {
  const files = soloFiles(false)
  const film: Clips = JSON.parse(readFileSync(new URL('../../../content/made-up/season/clips.json', import.meta.url), 'utf8'))
  if (indexed) Object.assign(files.season, { clipIndex: JSON.parse(JSON.stringify(film), (k, v) => k === 'players' ? undefined : v) })
  film.madeUp = madeUp
  const requests: string[] = []
  const state = { film, requests, status: supports ? 200 : 404, version: 'paper' }
  vi.stubGlobal('fetch', async (target: URL, options: RequestInit) => {
    requests.push(target.href)
    expect(options).toMatchObject({ credentials: 'same-origin', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' })
    const headers = { 'X-Season-Version': state.version, 'Content-Type': 'application/json' }
    if (target.href === url) return Response.json(film, { headers, status: state.status })
    const key = (Object.keys(names) as (keyof typeof names)[]).find(k => target.pathname === address + names[k] + '.json')!
    if (key === 'season' && supports) Object.assign(headers, { 'X-Season-Clips': '1' })
    return new Response(JSON.stringify(files[key], (k, v) => k === 'madeUp' ? madeUp : v), { headers })
  })
  return state
}

test.each([true, false])('lazy, versioned clips match the season flag %s in both directions', async madeUp => {
  const state = standIn(madeUp)
  const season = await readSeason(address, new AbortController())
  expect(season.clipIndex?.madeUp).toBe(madeUp)
  expect(state.requests).toHaveLength(9)
  expect(state.requests).not.toContain(url)
  const load = () => season.loadClips!(new AbortController().signal)
  expect(await load()).toEqual(state.film)
  expect(state.requests.at(-1)).toBe(url)
  state.status = 404
  await expect(load()).rejects.toThrow()
  state.status = 200
  state.version = 'other'
  await expect(load()).rejects.toThrow()
  state.version = 'paper'
  state.film.madeUp = !madeUp
  await expect(load()).rejects.toThrow()
  state.film.madeUp = madeUp
  delete state.film.clips[Object.keys(state.film.clips)[0]!]
  await expect(load()).rejects.toThrow()
})

test('a server without clips or a season without an index offers nothing', async () => {
  for (const [supports, indexed] of [[false, true], [true, false]]) {
    const { requests } = standIn(false, supports, indexed)
    const season = await readSeason(address, new AbortController())
    expect(season.data.madeUp).toBe(false)
    expect(season.loadClips).toBeUndefined()
    expect(requests).toHaveLength(9)
  }
})

test('the cutoff refuses a late reply and prevents new downloads', async () => {
  const { requests } = standIn(false)
  const season = await readSeason(address, new AbortController())
  const load = () => season.loadClips!(new AbortController().signal)
  const inFlight = load()
  expect(requests.at(-1)).toBe(url)
  vi.setSystemTime(MATCH_ENDS)
  await expect(inFlight).rejects.toThrow(/ended/)
  await expect(load()).rejects.toThrow(/ended/)
  await expect(readSeason(address, new AbortController())).rejects.toThrow(/ended/)
  expect(requests).toHaveLength(10)
})
