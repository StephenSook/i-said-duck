import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the waiting screens
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { SEATS, apply, newRoom, viewFor } from '../local/room.ts'
import { PlayScreen } from '../routes/Play.tsx'
import { Picture } from '../reveal/Picture.tsx'
import { CoachScreen } from '../routes/Coach.tsx'
import { BigScreen } from '../routes/Screen.tsx'
import { GOALS } from './words.ts'
import { LineNote, Outside } from './Join.tsx'

it('reserves a room while joining and offers a way back after a closed room', () => {
  const outside = (at: 'joining' | 'no-room') => renderToStaticMarkup(<MemoryRouter>
    <Outside live started at={at} fault={null} onJoin={vi.fn()} />
  </MemoryRouter>)
  expect(outside('joining')).toContain('aria-busy="true"')
  expect(outside('no-room')).toContain('This room has closed.')
  expect(outside('no-room')).toContain('Take my seat')
})

it.each(['/play', '/screen'] as const)('keeps a closed view while opening a fresh code form for %s', path => {
  const html = renderToStaticMarkup(<LineNote live retry={path} link={{ at: 'no-room', held: true, saved: true }} />)
  expect(html).toContain('has not been sent')
  expect(html).toContain('href="' + path + '"')
  expect(html).toContain('target="_blank"')
})

it('an empty lobby has one working way to open a playable practice', () => {
  const room = newRoom({ ...madeUp, habits: [] }, { codes: [] })
  const html = renderToStaticMarkup(<MemoryRouter>
    <CoachScreen view={viewFor('coach', room)} slot={room.id} ticket={null} busy={false} fault={null} send={vi.fn()} onNew={vi.fn()} />
  </MemoryRouter>)
  expect(html).toContain('No habit has a round ready')
  expect(html).toContain('href="/together"')
  expect(html).not.toContain('disabled')
})

it('keeps the words and hides answers and counts from the shared screen while waiting', () => {
  const room = newRoom(madeUp)
  const wording = 'Watch the corner.'
  const next = apply(room, 'coach', { type: 'seal', roundId: room.now.id, wording, goals: [GOALS[0]!.goal] }, { now: Date.now() })
  if ('refused' in next) throw Error(next.refused.why)
  let drawing = next.room
  const demo = renderToStaticMarkup(<BigScreen demo view={viewFor('screen', drawing)} slot={room.id} />)
  expect(demo).toContain('Waiting for one arrow')
  expect(demo).not.toContain('five answers')
  const roundId = room.now.id
  const scene = madeUp.scenes.find(s => s.scene.id === room.now.sceneId)!.scene
  for (const seat of SEATS) {
    const { x, y, level } = scene.players.find(p => p.seat === seat)!
    const draft = { path: [{ x, y }], leaveAt: 0, stamp: null, endLevel: level, hold: true as const }
    const locked = apply(drawing, seat, { type: 'lock', roundId, draft }, { now: Date.now() })
    if ('refused' in locked) throw Error(locked.refused.why)
    drawing = locked.room
    const html = renderToStaticMarkup(<BigScreen view={viewFor('screen', drawing)} slot={room.id} />)
    expect(html).toContain(wording)
    expect(html).not.toMatch(/data-arrow|of 5 locked/)
    expect(html).toContain('Getting the five answers')
  }
  const result = apply(drawing, 'coach', { type: 'reveal', roundId }, { now: Date.now() })
  if ('refused' in result) throw Error(result.refused.why)
  const view = viewFor(1, result.room)
  if (view.phase !== 'revealed') throw Error(view.phase)
  const phone = renderToStaticMarkup(<PlayScreen view={view} seat={1} slot={room.id} send={vi.fn()} fault={null} busy={false} />)
  expect(phone).toContain('Look at the big screen if you have one.')
  expect(phone).toContain('Show it on this phone')
  for (const drawn of [0.1, 0.5, 1]) {
    const html = renderToStaticMarkup(<Picture world={madeUp.world} shown={view.now} drawn={drawn} />)
    expect(html.match(/data-arrow=/g)).toHaveLength(SEATS.length)
  }
})
