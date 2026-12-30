import { Suspense } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Render the wait without a browser
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { newRoom, viewFor } from '../local/room.ts'
import { before } from '../story/example.ts'

const loaded = vi.hoisted(() => vi.fn())
const curves = vi.hoisted(() => vi.fn())
const routes = vi.hoisted(() => vi.fn())
vi.mock(import('../map/curve.ts'), async original => { curves(); return original() })
vi.mock(import('../map/route.ts'), async original => { routes(); return original() })
vi.mock('../reveal/Reveal.tsx', () => { loaded(); return { Reveal: () => 'Loaded' } })
vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../ui/motion.ts', () => ({ useStill: () => true }))

it('opens the form and pad without smoothing arrows or finding live walks', async () => {
  await import('./Solo.tsx')
  await import('./Steps.tsx')
  const early = [curves.mock.calls.length, routes.mock.calls.length]
  await import('../reveal/Picture.tsx')
  await import('../ground.ts')
  expect(curves).toHaveBeenCalledOnce()
  expect(routes).toHaveBeenCalledOnce()
  expect(early).toEqual([0, 0])
})

it('does not import the reveal when the opening form fetches Steps', async () => {
  await import('./Steps.tsx')
  await vi.dynamicImportSettled()
  const early = loaded.mock.calls.length
  await import('./After.tsx')
  expect(loaded).toHaveBeenCalledOnce()
  expect(early).toBe(0)
})

it('shows a wait instead of an empty screen when the locked round opens before the reveal loads', async () => {
  vi.resetModules()
  const { Steps } = await import('./Steps.tsx')
  const room = { ...newRoom(sample), phase: 'revealed' as const, shown: [before] }
  const html = renderToStaticMarkup(<Suspense fallback={null}><Steps room={room} coach={viewFor('coach', room)} side="" seat={null}
    saved fault={null} tell={vi.fn()} show={vi.fn()} restart={vi.fn()} onRead={vi.fn()} chooseRecording={vi.fn()} /></Suspense>)
  expect(html).toContain('One moment')
  expect(html).not.toContain('data-arrow')
})

it('offers a partial reveal on the next shared pad without showing the first arrow', async () => {
  const { Steps } = await import('./Steps.tsx')
  const room = newRoom(sample, { sceneId: before.scene.id, revealAfter: 0 })
  room.phase = 'drawing'
  room.passing = true
  room.now.wording = before.wording
  room.now.answers = [before.answers.find(a => a.seat === 1)!]
  const html = renderToStaticMarkup(<MemoryRouter><Steps room={room} coach={viewFor('coach', room)} side="" seat={2} take={vi.fn()}
    saved fault={null} tell={vi.fn()} show={vi.fn()} restart={vi.fn()} onRead={vi.fn()} chooseRecording={vi.fn()} /></MemoryRouter>)
  const { SeatPicker } = await import('../ui/SeatPicker.tsx')
  const seats = renderToStaticMarkup(<SeatPicker locked={[1]} you={2} take={vi.fn()} />)
  expect(seats).toContain('Seat 1 taken')
  expect(seats).toContain('Take seat 3')
  expect(html).not.toContain('data-arrow=')
  expect(html.includes('Show it with 1 of 5')).toBe(true)
})

it('shows a wait on a direct link to the example reveal', async () => {
  const { Solo } = await import('./Solo.tsx')
  vi.stubGlobal('window', {})
  try {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/?example=reveal']}>
      <Suspense fallback={null}><Solo /></Suspense>
    </MemoryRouter>)
    expect(html).toContain('One moment')
  } finally { vi.unstubAllGlobals() }
})
