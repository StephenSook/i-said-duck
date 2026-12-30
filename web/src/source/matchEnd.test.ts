import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'

const server = '../../../server/src/match.ts'
const { MATCH_ENDS } = await import(server) as { MATCH_ENDS: number }

it('uses the server cutoff on the website and both phones', async () => {
  expect(MATCH_ENDS).toBe(Date.UTC(2027, 1, 3, 23))
  const web = await import('./matchEnd.ts')
  expect(web.MATCH_ENDS).toBe(MATCH_ENDS)
  expect(web.mayShow(false, MATCH_ENDS - 1)).toBe(true)
  expect(web.mayShow(false, MATCH_ENDS)).toBe(false)
  expect(web.mayShow(true, Date.UTC(2027, 2, 1))).toBe(true)
  for (const file of ['ios/Packages/DuckKit/Sources/DuckKit/LiveSeat.swift',
    'android/room/src/main/kotlin/com/stephensookra/isaidduck/room/live/LiveSeat.kt']) {
    const source = readFileSync(new URL('../../../apps/' + file, import.meta.url), 'utf8')
    expect(Number(/MATCH_ENDS = ([\d_]+)/.exec(source)?.[1]?.replaceAll('_', '')), file).toBe(MATCH_ENDS)
  }
})

it('clears a previous visit and season without clearing practice or settings', async () => {
  const { clearMatchData } = await import('./matchEnd.ts')
  const { keep, kept } = await import('../local/keep.ts')
  const visit = 's'.repeat(22)
  const season = JSON.stringify(['/solo/example/', false])
  const example = { madeUp: true }
  const entries: Record<string, string> = { 'duck-source': season }
  const store = Object.assign(entries, {
    getItem: (key: string) => entries[key] ?? null,
    setItem: (key: string, value: string) => { entries[key] = value },
    removeItem: (key: string) => { delete entries[key] },
  })
  vi.stubGlobal('sessionStorage', store)
  try {
    keep('duck-floors-saved' + visit, true)
    const pad = 'duck-visit-' + visit + '-draft-1'
    const practice = 'duck-visit-' + 'p'.repeat(22) + '-draft-1'
    for (const key of [pad, 'duck-draft-match-next-1', 'duck-table-match-next', practice, 'duck-loops-paused', 'duck-draft-alone-first-1', 'duck-draft-alone-other-1']) keep(key, example)
    keep('duck-step-test', { room: { now: { sealHash: 'first' } } })
    keep('duck-together', { season: 'sample', ...example })
    keep('duck-sentences', [example, { ...example, madeUp: false }])
    clearMatchData()
    for (const key of [pad, 'duck-draft-match-next-1', 'duck-table-match-next', 'duck-step-test', 'duck-draft-alone-first-1']) expect(kept(key)).toBeNull()
    for (const key of [practice, 'duck-loops-paused', 'duck-draft-alone-other-1', 'duck-together']) expect(kept(key)).toMatchObject(example)
    expect(kept('duck-sentences')).toEqual([example])
  } finally { vi.unstubAllGlobals() }
})

it('still erases a match draft if the player left the room before the cutoff', async () => {
  const { watchMatchEnd } = await import('./matchEnd.ts')
  const { keep, kept } = await import('../local/keep.ts')
  vi.useFakeTimers({ now: MATCH_ENDS - 1 })
  vi.stubGlobal('window', new EventTarget())
  const finish = vi.fn()
  try {
    const leave = watchMatchEnd(finish)
    keep('duck-draft-match-example-1', { madeUp: true })
    leave()
    vi.advanceTimersByTime(1)
    expect(kept('duck-draft-match-example-1')).toBeNull()
    expect(finish).not.toHaveBeenCalled()
  } finally { vi.useRealTimers(); vi.unstubAllGlobals() }
})

it('rearms across a long wait and stops once, even after a clock change', async () => {
  const { watchMatchEnd } = await import('./matchEnd.ts')
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 29) })
  const finish = vi.fn()
  try {
    const stop = watchMatchEnd(finish)
    vi.advanceTimersByTime(MATCH_ENDS - Date.now() - 1)
    expect(finish).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(finish).toHaveBeenCalledOnce()
    stop()
    expect(vi.getTimerCount()).toBe(0)
  } finally { vi.useRealTimers() }
})

it('releases a downloaded season including references held by map and filter modules', async () => {
  const { releaseSeason } = await import('./matchEnd.ts')
  const { seasonOf } = await import('./season.ts')
  const { soloFiles } = await import('../habits/testing.ts')
  const toy = soloFiles(true)
  const madeUp = seasonOf(toy)
  const match = seasonOf(JSON.parse(JSON.stringify(toy).replaceAll('"madeUp":true', '"madeUp":false')))
  const { world, scenes, habits } = match.content
  const { places } = world
  const choice = habits[0]!
  const all = match.data.habits
  const counts = choice.early
  expect(all.length).toBeGreaterThan(0)
  expect(counts.rounds).toBeGreaterThan(0)
  expect(scenes.length).toBeGreaterThan(0)
  expect(world.places.length).toBeGreaterThan(0)
  releaseSeason(match)
  expect(scenes).toHaveLength(0)
  expect(places).toHaveLength(0)
  expect(world.places).toBeUndefined()
  expect(choice.early).toBeUndefined()
  expect(all).toHaveLength(0)
  expect(counts.rounds).toBeUndefined()
  expect(madeUp.content.world.places.length).toBeGreaterThan(0)
})

it('finds a left match room when the browser keeps nothing and only the memory of the page holds it', async () => {
  const { clearMatchData } = await import('./matchEnd.ts')
  const { keep, kept } = await import('../local/keep.ts')
  const room = 'm'.repeat(22)
  const other = 'n'.repeat(22)
  const off = () => { throw new Error('storage is off') }
  vi.stubGlobal('sessionStorage', { getItem: off, setItem: off, removeItem: off })
  try {
    keep('duck-floors-room' + room, true)
    keep('duck-draft-' + room + '-1-sample', { path: [] })
    keep('duck-draft-' + other + '-1-sample', { path: [] })
    clearMatchData()
    expect(kept('duck-draft-' + room + '-1-sample')).toBeNull()
    expect(kept('duck-draft-' + other + '-1-sample')).toEqual({ path: [] })
  } finally { vi.unstubAllGlobals() }
})
