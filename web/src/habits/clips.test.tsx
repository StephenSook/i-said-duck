import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the actual map without a browser
import { expect, test, vi } from 'vitest'
import { clipFor, ClipFrame, WatchClip, type Clips } from './Clip.tsx'
import { roundExamples } from './say.ts'
import { shipped } from './testing.ts'

const data = shipped()
const film: Clips = JSON.parse(readFileSync(new URL('../../../content/made-up/season/clips.json', import.meta.url), 'utf8'))
const habit = data.habits.find(h => h.id === 'teapots-courtyard-defence-turret')!
const early = habit.boxes.filter(b => b.part === 'early')
const [box, other] = roundExamples(early)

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
