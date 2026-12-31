import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Check the pages without a browser.
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../content.ts'
import { CardView } from '../reveal/CardView.tsx'
import { Reveal } from '../reveal/Reveal.tsx'
import { doneMeans } from '../reveal/say.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import { practice } from '../table/practice.ts'
import { Bar } from '../ui/Bar.tsx'
import { GOALS } from '../ui/words.ts'
import { SavedCards } from './Cards.tsx'
import { cardFor } from './cards.ts'

vi.mock('../ui/loops.ts', () => ({ usePaused: () => false, watchIdle: vi.fn() }))
vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
afterEach(() => vi.unstubAllGlobals())

function round() {
  const data = new FormData()
  for (let n = 1; n <= 5; n++) data.set('place' + n, n === 2 ? 'The corner' : 'Stay here')
  data.set('leave2', '3')
  return practice(data, sample, undefined, { seat: 2, ability: 'Drone', goal: GOALS[0]!.goal })
}

function reveal(shown = round()) {
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  return render(<MemoryRouter><Reveal shown={shown} world={sample.world} action="Next" /></MemoryRouter>)
}

it('shows just one what-if clock beside the five original arrows', () => {
  const html = reveal()
  expect(html.includes('If seat 2 leaves 2 seconds earlier, the job is done.')).toBe(true)
  expect(html.match(/data-what-if/g)).toHaveLength(1)
  expect(html.match(/data-arrow=/g)).toHaveLength(5)
})

it('offers the other spot only for a complete set of arrows', () => {
  const shown = round()
  expect(reveal(shown).includes('What if they move it?')).toBe(true)
  shown.answers.pop()
  expect(reveal(shown)).not.toContain('What if they move it?')
})

it('offers to keep the final line on this device', () => {
  const shown = round()
  const { early, later, others } = shown.habit
  const card = { early, later, others, who: '', withWhat: '', when: '', skipIf: '', leftOpen: true }
  const html = render(<MemoryRouter><CardView world={sample.world} shown={shown} roomId="test" line="Leave it open." card={card} /></MemoryRouter>)
  expect(html.includes('Save this card')).toBe(true)
})

it('states the goal at the marked spot without assigning an empty seat', () => {
  const shown = round()
  const { early, later, others } = shown.habit
  const card = { early, later, others, who: '', withWhat: '', when: '', skipIf: '', leftOpen: true }
  const view = () => render(<MemoryRouter><CardView world={sample.world} shown={shown} roomId="test" line="Leave it open." card={card} /></MemoryRouter>)
  shown.answers = []
  expect(view()).toContain('Done means: one person clears the corner with an ability.')
  shown.goals = [{ ...GOALS[0]!.goal, who: 'any' }]
  expect(view()).toContain('Done means: at least one person clears the corner with an ability.')
  shown.goals = [GOALS[1]!.goal]
  expect(view()).toContain('Done means: everyone goes around the corner.')
  shown.goals = [GOALS[2]!.goal]
  expect(view()).toContain('Done means: nobody spends anything on the corner.')
  shown.goals = []
  expect(view()).not.toContain('Done means')
})

it('a job the coach changed never stands beside another goal', () => {
  const shown = round()
  const { early, later, others } = shown.habit
  const job = { early, later, others, who: 'Seat 2', withWhat: 'the drone', when: 'first', skipIf: '', leftOpen: false }
  const done = (card: typeof job) => doneMeans(shown, sample.world, card)
  shown.answers = []
  shown.goals = GOALS.map(g => g.goal)
  expect(done(job)).toBe('Done means: one person clears the corner with an ability.')
  expect(done({ ...job, who: 'Everyone', withWhat: 'a way around' })).toBe('Done means: everyone goes around the corner.')
  expect(done({ ...job, who: '', leftOpen: true })).toContain(' or ')
  shown.goals = [GOALS[2]!.goal]
  expect(done(job)).toBe('')
  expect(done({ ...job, who: 'Everyone', withWhat: 'no ability here' })).toBe('Done means: nobody spends anything on the corner.')
})

it('reopens a saved goal beside a card saved before goals were included', () => {
  const old = { ...cardFor(round(), 'Wait for the signal.'), saved: new Date().toISOString() }
  const done = 'Done means: everyone goes around the corner.'
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([old, { ...old, id: 'next', done }]) })
  const html = render(<SavedCards />)
  expect(html.match(/Wait for the signal\./g)).toHaveLength(2)
  expect(html.match(/Done means:/g)).toHaveLength(1)
  expect(html).toContain(done)
})

it('links both menus to the coach room', () => {
  const html = render(<MemoryRouter><Bar bare={false} loops={false} /></MemoryRouter>)
  expect(html.match(/href="\/coach"/g)).toHaveLength(2)
})

it('shows dated marks together only for cards about the same habit', () => {
  const card = cardFor(round(), 'Wait for the signal.')
  const saved = new Date().toISOString()
  const rows = ['Saw it', 'Could not tell', 'Did not see it'].map((mark, i) => ({
    ...card, id: String(i), habit: i === 2 ? 'another' : card.habit, saved, mark, marked: saved,
  }))
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(rows) })
  const html = render(<SavedCards />)
  const lists = html.match(/<ul[^>]*aria-label="Same habit".*?<\/ul>/g)!
  expect(lists).toHaveLength(2)
  for (const list of lists) {
    expect(list).toMatch(/Saw it, .*\d{4}/)
    expect(list).toMatch(/Could not tell, .*\d{4}/)
    expect(list).not.toContain('Did not see it')
  }
})

it('puts five timed steps and a print button in the lobby', () => {
  const html = render(<MemoryRouter><CoachScreen ticket={null} view={{ phase: 'lobby', seats: [], habits: [] }}
    slot="test" send={vi.fn()} busy={false} fault={null} onNew={vi.fn()} /></MemoryRouter>)
  expect(html.includes('Print guide')).toBe(true)
  expect(html.match(/\d min/g)).toHaveLength(5)
  const guide = html.split('data-guide=""')[1]!.split('</details>')[0]!
  expect(guide.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length).toBeLessThan(200)
})
