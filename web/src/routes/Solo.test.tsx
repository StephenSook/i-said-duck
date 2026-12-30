import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check the first render without a browser
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import openings from '../../../content/made-up/openings.json'
import { madeUp } from '../content.ts'
import { examples, practice } from '../local/courtyard.ts'
import { keep } from '../local/keep.ts'
import { newRoom, writingView } from '../local/setup.ts'
import { packRoom } from '../local/snapshot.ts'
import { useSteps, type Step } from '../local/useSteps.ts'
import { firstWords } from '../ui/Sentence.tsx'
import { GOALS } from '../ui/words.ts'
import { ourTurret } from '../us.ts'
import { WayIn } from './OtherMaps.tsx'
import { Practice, Solo } from './Solo.tsx'
import { Start } from './Start.tsx'

vi.mock('../ui/later.tsx', () => ({ later: () => ({ Page: () => 'Waiting for file' }) }))
vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ above, children }: { above?: React.ReactNode; children: React.ReactNode }) => <>{children}{above}</> }))
vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
beforeEach(() => { vi.stubGlobal('window', { location: { pathname: '/', search: '', hash: '' } }) })
afterEach(() => vi.unstubAllGlobals())

const words = 'Wait at the gate.'
const hash = '#round=pond-1&step=draw&words=Go.'
it('offers one link to the tour and loads the tour only on request', () => {
  const home = render(<MemoryRouter><Solo /></MemoryRouter>)
  expect(home.match(/href="\/#tour"/g) ?? []).toHaveLength(1)
  expect(home).toContain('Play the example')
  expect(render(<MemoryRouter initialEntries={['/#tour']}><Solo /></MemoryRouter>)).toBe('Waiting for file')
})

it('opens the draft from the season form ahead of a drawing link', () => {
  const open = (step?: string) => render(<MemoryRouter initialEntries={[{ pathname: '/', hash, state: { step } }]}><Solo /></MemoryRouter>)
  expect(open()).toBe('Waiting for file')
  window.duckDraft = { id: 'gate', text: words, picked: [1] }
  keep('duck-words-gate-start', window.duckDraft)
  expect(open()).toContain(words)
  keep('duck-step-link', { room: packRoom(newRoom(madeUp)), side: '' })
  expect(open('link').includes(words)).toBe(true)
})

const reload = () => render(<MemoryRouter initialEntries={[{ pathname: '/', state: { step: 'open' } }]}>
  <Practice choose={practice} WayIn={WayIn} />
</MemoryRouter>)

it('shows the reason and checks the suggested answer for each made-up opening', () => {
  const maps = [...examples, practice(ourTurret)]
  expect(openings.madeUp).toBe(true)
  expect(openings.pairs.flatMap(p => p.rounds).sort()).toEqual(maps.flatMap(m => m.scenes.map(s => s.scene.id)).sort())
  for (const pair of openings.pairs) for (const sceneId of pair.rounds) {
    const room = newRoom(practice(null, sceneId), { sceneId, revealAfter: 0 })
    keep('duck-step-open', { room: packRoom(room), side: '' })
    const page = reload()
    expect(page).toContain(pair.words ?? firstWords(writingView(room).habit))
    expect(page).toContain(pair.why)
    if (pair.place) expect(page).toContain('selected="">' + pair.place)
    keep(`duck-words-${room.id}-start`, { text: words })
    const edit = reload()
    expect(edit).toContain(words)
    expect(edit).toContain('checked=""/>' + GOALS.find(g => g.goal.how === pair.how)!.say)
  }
})

it.each([false, true])('renders the saved opening before Steps, typed = %s', typed => {
  const room = newRoom(madeUp, { revealAfter: 0 })
  keep('duck-step-open', { room: packRoom(room), side: '' })
  if (typed) keep(`duck-words-${room.id}-start`, { text: words, picked: [1] })
  expect(reload()).toContain(typed ? words : 'Use my words')
})

it('keeps passing on the right map and refuses a scene from another habit or version', () => {
  const room = packRoom(newRoom(practice(ourTurret), { revealAfter: 0 }))
  room.passing = true
  keep('duck-step-open', { room, side: '' })
  expect(reload()).toMatch(/checked=""[^>]*\/>Pass between five players/)
  for (const bad of [{ ...room, version: 0 }, { ...room, habitId: madeUp.scenes[0]!.habitId }]) {
    keep('duck-step-open', { room: bad, side: '' })
    expect(reload()).toContain('We started a new practice')
  }
  keep('duck-step-open', { room, side: '', mine: { path: [] } })
  expect(reload().includes('We started a new practice')).toBe(true)
})

it('still waits for Steps to check a saved drawing', () => {
  const room = packRoom(newRoom(madeUp))
  keep('duck-step-open', { room: { ...room, phase: 'drawing' }, side: '' })
  expect(reload()).toBe('Waiting for file')
})

it('keeps the failed save with the step when the page mounts again', () => {
  const steps = new Map<string, Step>()
  const room = newRoom(madeUp)
  vi.stubGlobal('history', { replaceState: vi.fn() })
  vi.stubGlobal('sessionStorage', { setItem: () => { throw Error('Storage off') } })
  let current!: ReturnType<typeof useSteps>
  function Page() {
    current = useSteps(steps, vi.fn(), () => room, null)
    return null
  }
  render(<MemoryRouter><Page /></MemoryRouter>)
  current.go(current.step, 'initial')
  const [step] = steps.keys()
  expect(step).toBeTruthy()
  render(<MemoryRouter initialEntries={[{ state: { step } }]}><Page /></MemoryRouter>)
  expect(current.step.saved).toBe(false)
})

it('keeps a focusable retry button while the request is pending', () => {
  const html = render(<MemoryRouter><Start content={madeUp} slot="retry" passing={false} onPass={vi.fn()}
    onGo={vi.fn()} onHabit={vi.fn()} view={writingView(newRoom(madeUp))} fault="Failed" retry waiting /></MemoryRouter>)
  expect(html.match(/<button type="submit"[^>]*>[^<]*/)?.[0]).toMatch(/aria-disabled="true"[^>]*>One moment/)
})
