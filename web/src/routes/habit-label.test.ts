import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check the label without a browser
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { InLiveRoom } from '../local/inLiveRoom.ts'
import { CoachScreen } from './Coach.tsx'

// The pages show a match season, but the room on the server still gives made-up rounds.
vi.mock('../content.ts', async original => {
  const real = await original<typeof import('../content.ts')>()
  return { ...real, madeUp: { ...real.sample, madeUp: false } }
})

it.each([[true, 'made-up rounds'], [false, 'matches']])('a coach picks a habit whose label tells where its rounds come from, live = %s', (live, from) => {
  const view = { phase: 'lobby' as const, seats: [], habits: sample.habits }
  const screen = createElement(CoachScreen, { view, slot: 'test', ticket: null, busy: false, fault: null, send: vi.fn(), onNew: vi.fn() })
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(InLiveRoom.Provider, { value: live }, screen)))
  expect(html).toContain('Pick what they keep doing')
  expect(html.match(/Counted in [a-z-]+( rounds)?/g)).toEqual(['Counted in ' + from])
})
