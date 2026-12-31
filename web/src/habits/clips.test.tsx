import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the actual map without a browser
import { expect, test, vi } from 'vitest'
import { clipFor, ClipFrame, clipTime, WatchClip, type Clips } from './Clip.tsx'
import { roundExamples } from './say.ts'
import * as source from '../source/index.ts'
import { bundledClips } from '../source/bundledClips.ts'
import { clipListing } from '../source/clips.ts'
import { MATCH_ENDS } from '../source/matchEnd.ts'
import { seasonOf } from '../source/season.ts'
import { shipped, soloFiles } from './testing.ts'

const data = shipped()
const film: Clips = JSON.parse(readFileSync(new URL('../../../content/made-up/season/clips.json', import.meta.url), 'utf8'))
const habit = data.habits.find(h => h.id === 'teapots-courtyard-defence-turret')!
const early = habit.boxes.filter(b => b.part === 'early')
const [box, other] = roundExamples(early)

test('the shipped recordings match the scene list and older files still load', async () => {
  const index = clipListing(film)
  expect(index.after?.length).toBeGreaterThan(0)
  expect(JSON.stringify(index)).not.toContain('"track"')
  const old = { madeUp: true, clips: film.clips }
  try {
    vi.stubGlobal('fetch', async () => Response.json(film))
    await expect(bundledClips(index)).resolves.toEqual(film)
    await expect(bundledClips(clipListing(old))).rejects.toThrow()
    vi.stubGlobal('fetch', async () => Response.json(old))
    await expect(bundledClips(index)).rejects.toThrow()
    await expect(bundledClips(clipListing(old))).resolves.toEqual(old)
  } finally { vi.unstubAllGlobals() }
})

test('the clock uses the round start for a device set before play', () => {
  const time = (hit: boolean, at: number) => clipTime({ hit, useAt: null }, 'turret', at)
  expect(time(true, 0)).toBe('Turret set before the round started')
  expect(time(false, 0)).toBe('The round starts')
  for (const hit of [true, false]) {
    expect(time(hit, 1)).toBe('1 second into the round')
    expect(time(hit, 10)).toBe('10 seconds into the round')
  }
})

test('the clock keeps zero, tenths and the old two-second default distinct', () => {
  const time = (useAt: number, at: number, hit = true) => clipTime({ hit, useAt }, 'turret', at)
  expect(time(0, 0)).toBe('Turret used')
  expect(time(1.3, 1.2)).toBe('0.1 seconds before')
  expect(time(1.3, 1.3)).toBe('Turret used')
  expect(time(1.3, 1.3, false)).toBe('Same moment')
  expect(time(1.3, 1.4, false)).toBe('0.1 seconds after')
  expect(clipTime(clipFor(film, habit, box!)!, 'turret', 0)).toBe('2 seconds before')
})

test('the button needs a matching index entry and rendering it makes no request', () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const render = () => renderToStaticMarkup(<WatchClip data={data} habit={habit} box={box!}>Still map</WatchClip>)
  try {
    vi.stubGlobal('__CLIP_INDEX__', null)
    expect(render()).toBe('Still map')
    vi.stubGlobal('__CLIP_INDEX__', film)
    expect(render()).toContain('Watch these 10 seconds')
    expect(request).not.toHaveBeenCalled()
  } finally { vi.unstubAllGlobals() }
})

test('only the matching habit, map, match, round, day, place and result can play', () => {
  expect(clipFor(film, habit, box!)).toBeDefined()
  expect(clipFor(film, habit, roundExamples(early, false)[0]!)).toBeDefined()
  expect(clipFor(film, habit, other!)).toBeUndefined()
  expect(clipFor(undefined, habit, box!)).toBeUndefined()
  expect(clipFor({ ...film, madeUp: false }, habit, box!)).toBeUndefined()
  expect(clipFor(film, { ...habit, map: 'rooftops' }, box!)).toBeUndefined()
  expect(clipFor(film, { ...habit, id: 'other' }, box!)).toBeUndefined()
  for (const change of [{ match: 'M1' }, { roundNumber: null }, { date: null }, { stood: null }, { hit: false }])
    expect(clipFor(film, habit, { ...box!, ...change })).toBeUndefined()
})

test('no position before the first sample, no guessed path and no dot older than two seconds', () => {
  const clip = clipFor(film, habit, box!)!
  const frame = (at: number) => renderToStaticMarkup(<ClipFrame world={data.worlds[habit.map]!} habit={habit}
    players={[{ agent: 'killjoy', side: 'defence', track: [[1, 22, 25], [5, 30, 25]] }]} at={at} />)
  expect(frame(0)).not.toContain('data-agent')
  expect(frame(2)).toContain('cx="22"')
  expect(frame(2)).not.toContain('seconds old')
  expect(frame(2.5)).toContain('Killjoy, 1.5 seconds old')
  expect(frame(3)).toContain('cx="22"')
  expect(frame(3.1)).not.toContain('data-agent')
  expect(frame(5)).toContain('cx="30"')
  const opening = renderToStaticMarkup(<ClipFrame world={data.worlds[habit.map]!} habit={habit} players={clip.players} at={0} />)
  expect(opening.match(/data-agent=/g)).toHaveLength(10)
})

test('each season plays only its own kind of clip', () => {
  const match = { ...film, madeUp: false }
  expect(clipFor(match, habit, box!, false)).toBeDefined()
  expect(clipFor(film, habit, box!, false)).toBeUndefined()
  expect(clipFor(match, habit, box!, true)).toBeUndefined()
  expect(clipFor(film, habit, box!, true)).toBeDefined()
})

test('an uploaded round needs server support, a matching index and time left', () => {
  const season = seasonOf(JSON.parse(JSON.stringify(soloFiles(false), (key, value) => key === 'madeUp' ? false : value)))
  const selected = vi.spyOn(source, 'selected', 'get').mockReturnValue(season)
  const clock = vi.spyOn(Date, 'now').mockReturnValue(MATCH_ENDS - 1)
  const request = vi.fn()
  const render = () => renderToStaticMarkup(<WatchClip data={season.data} habit={habit} box={box!}>Still map</WatchClip>)
  try {
    vi.stubGlobal('__CLIP_INDEX__', film)
    season.clipIndex = clipListing({ ...film, madeUp: false })
    expect(render()).toBe('Still map')
    season.loadClips = request
    expect(render()).toContain('Watch these 10 seconds')
    clock.mockReturnValue(MATCH_ENDS)
    expect(render()).toBe('Still map')
    expect(request).not.toHaveBeenCalled()
  } finally { selected.mockRestore(); clock.mockRestore(); vi.unstubAllGlobals() }
})
