import type { Answer, Seat, Shown } from '@duck/contracts'
import { readArrows } from '@duck/reader'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's HTML writer
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { keep } from '../local/keep.ts'
import { coverageAt } from '../table/model.ts'
import { suggestedLine } from '../ui/CoachForms.tsx'
import { apply, newRoom, readRound, viewFor, SEATS } from '../local/room.ts'
import { CoachScreen } from '../routes/Coach.tsx'
import { Results } from '../routes/Saved.tsx'
import { CardView } from './CardView.tsx'
import { Compare } from './Compare.tsx'
import { Paths } from './Paths.tsx'
import { Picture, PlayersSaid, Reveal } from './Reveal.tsx'
import { TimeStrip } from './TimeStrip.tsx'
import { cardText, extraWalkers, feelLine, goalLine, resultTitle, spotLine, summary } from './say.ts'

vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))

const { world } = madeUp
const { scene, habitId, roundEndsAt } = madeUp.scenes[0]!
const habit = madeUp.habits.find(h => h.id === habitId)!
const spot = [{ x: 20, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 6 }, { x: 20, y: 6 }]
const go = (seat: Seat, x: number, leaveAt = 0): Answer => ({
  seat, roundId: 'round-1', path: [{ x: 2, y: 3 }, { x, y: 3 }], leaveAt, stamp: null, endLevel: 0,
})
function show(...answers: Answer[]): Shown {
  const goals: Shown['goals'] = [{ who: 'one', how: 'clear-with-ability', grade: 'best' }]
  return {
    id: 'round-1', kind: 'first', scene, habit, roundEndsAt, entryAt: 10, wording: 'Go-around, then GO-AROUND!', goals,
    notes: { habitId, early: habit.early, text: '', spot, spotLevel: 0 }, sealHash: '', sealedAt: '', salt: '',
    answers, reasons: [], seats: SEATS.map(seat => ({ seat, state: answers.some(a => a.seat === seat) ? 'answered' : 'no-answer' })),
    reading: readArrows(answers, spot, goals, 10),
  }
}
const picture = (shown: Shown) => render(<Picture shown={shown} world={world} />)
const lit = (html: string) => [...html.matchAll(/data-dot="(\d)"[^>]*><(?:rect|circle)[^>]*fill="#ffc93c"/g)].map(m => m[1])

it('an empty round has no outline, open spot, score or arrival claim', () => {
  const shown = show()
  expect(shown.scene.madeUp).toBe(true)
  expect(summary(shown)).toBe('Nobody answered.')
  expect(picture(shown)).toContain('>Nobody answered.<')
  expect(picture(shown)).not.toMatch(/data-empty-uniform|data-arrow|data-spot="open"/)
  expect(goalLine(shown)).not.toMatch(/match|left this open/)
  expect(render(<TimeStrip shown={shown} />)).not.toContain('Nobody reaches')
})

it('only an unanswered job gets an outline, never a late or uncertain arrival', () => {
  const miss = show(go(1, 12))
  expect(picture(miss)).toContain('data-empty-uniform')
  expect(picture(miss)).toContain('>Nobody took this job.<')
  expect(render(<TimeStrip shown={miss} />)).toContain('A white circle shows when a path stops outside the spot.')
  for (const shown of [show(go(1, 23, 9)), show(go(1, 20.1))]) {
    expect(picture(shown)).not.toContain('data-empty-uniform')
    expect(lit(picture(shown))).toEqual([])
  }
  expect(picture(show(go(1, 20.1)))).toContain('Too close to call')
})

it('a drone can cover the spot even if the arrow stops short', () => {
  const shown = show({ ...go(2, 18), stamp: { ability: 'Drone', at: 1 } })
  expect(shown.reading).toMatchObject({ sure: true, owner: 'nobody', uncoveredFor: 0, goalsMet: [true] })
  expect(picture(shown)).not.toContain('data-empty-uniform')
  expect(spotLine(shown)).toBe('Seat 2 covers the spot with an ability.')
  expect(summary(shown)).toBe('Seat 2 has the job. 1 arrow, 1 plan.')
  const before = { ...show(go(3, 12)), id: 'before' }
  const compare = render(<MemoryRouter><Compare world={world} before={before} now={shown} control={null} alone /></MemoryRouter>)
  expect(compare).toContain('Before: nobody who answered had the job. After: seat 2 has it.')
  expect(compare).not.toContain('>Seat 2 has the job.<')
  const page = savedResults([before, shown])
  expect(page).toMatch(/>Seat 2 has the job\.<\/p><p[^>]*>1 arrow, 1 plan\.<\/p>/)
  expect(page).not.toContain('covers the spot with an ability')
  expect(lit(picture(shown))).toEqual(['2'])
})

it('does not say the drone user walked into the spot too', () => {
  const shown = show({ ...go(2, 18), stamp: { ability: 'Drone', at: 1 } }, go(1, 23))
  expect(resultTitle(shown)).toBe('Seat 2 has the job.')
  expect(extraWalkers(shown)).toBe('One went there.')
})

it('names multiple clears only for a sure match, never an empty seat or a walker', () => {
  const shown = show(...([4, 2, 1] as const).map(seat => ({ ...go(seat, 23), stamp: seat === 1 ? null : { ability: 'Drone', at: 1 } })))
  expect(resultTitle(shown)).toBe('3 arrows, 2 plans.')
  shown.goals[0]!.who = 'any'
  shown.reading = readArrows(shown.answers, spot, shown.goals, 10)
  expect(shown.reading.goalsMet).toEqual([true])
  expect(resultTitle(shown)).toBe('Seats 2 and 4 have the job.')
  shown.reading.sure = false
  expect(resultTitle(shown)).toBe('3 arrows, 2 plans.')
})

it('lights every seat there in time, leaving the late and missing seats alone', () => {
  const shown = show(go(1, 23), go(3, 23), go(5, 23, 9))
  expect(lit(picture(shown))).toEqual(['1', '3'])
  expect(summary(shown)).toContain('Seats 1 and 3 reach the spot in time.')
  expect(picture(shown)).not.toContain('data-empty-uniform')
})

it('keeps the sentence plain until a word is tapped, then marks each copy', () => {
  const shown = show(go(1, 12))
  expect(render(<PlayersSaid shown={shown} />)).not.toMatch(/Players said|unsaid|<u /)
  shown.reasons = [{ seat: 1, reason: { word: 'go-around', basis: 'chose-it' } }]
  const html = render(<PlayersSaid shown={shown} />)
  expect(html).toContain('Players said')
  expect(html.match(/<u /g)).toHaveLength(2)
  expect(html).toContain('class="unsaid">then')
})

it('counts only answered seats and shares the same line with the card and team chat', () => {
  const shown = show(go(4, 12), go(1, 12), go(3, 12), go(2, 12), go(5, 12))
  const reason = { word: 'go-around', basis: 'chose-it' } as const
  const said = () => render(<PlayersSaid shown={shown} />)
  shown.reasons = [{ seat: 3, reason }]
  expect(said()).not.toMatch(/guessing|sure|did not say/)
  shown.reasons.push(...([4, 1, 2] as const).map(seat => ({ seat, reason: { ...reason, feel: 'guessing' as const } })))
  const line = '3 of 5 were guessing. 2 did not say.'
  const card = { ...habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  expect(said()).toContain(line)
  expect(render(<Paths shown={shown} world={world} />)).not.toMatch(/did not say|was sure|was guessing/)
  expect(said()).not.toContain('The arrows match')
  expect(render(<CardView world={world} roomId="test" shown={shown} line="Still open." card={card} />)).toContain(line)
  expect(cardText('Still open.', card, shown)).toContain(line)
  const next = { ...show(go(2, 12)), id: 'round-2', kind: 'new-words' as const }
  const compare = render(<MemoryRouter><Compare world={world} before={shown} now={next} control={null} alone /></MemoryRouter>)
  expect(compare.split(line)).toHaveLength(2)
  shown.answers = [go(3, 12), go(1, 12)]
  shown.reasons[0]!.reason = { ...reason, feel: 'sure' }
  expect(said()).toContain('1 of 2 was guessing.')
  const paths = render(<Paths shown={shown} world={world} />)
  expect(paths).toContain('Seat 3 chose')
  expect(paths).not.toMatch(/was sure|was guessing|did not say/)
  shown.answers = [go(3, 12)]
  expect(said()).toContain('1 of 1 was sure.')
})

it('reads the shared live count and uses it instead of any old choices', async () => {
  const { default: fixture } = await import('../../../contracts/fixtures/server/view-revealed-feel.json')
  expect(fixture.madeUp).toBe(true)
  const shown = structuredClone(fixture.msg.view.now) as unknown as Shown
  const line = '1 of 4 was guessing. 3 did not say. The arrows match, but not everyone was sure.'
  expect(feelLine(shown)).toBe(line)
  shown.reasons = []
  expect(render(<PlayersSaid shown={shown} />)).toContain(line)
  const mixed = show(...SEATS.map(n => go(n, 12)))
  mixed.reasons = [{ seat: 1, reason: { word: 'wait', basis: 'chose-it', feel: 'sure' } }]
  mixed.feelCount = { guessing: 3, sure: 1 }
  expect(feelLine(mixed)).toBe('3 of 5 were guessing. 1 did not say.')
  mixed.feelCount = { guessing: 0, sure: 2 }
  expect(feelLine(mixed)).toBe('2 of 5 were sure. 3 did not say.')
  mixed.feelCount = { guessing: 0, sure: 0 }
  expect(feelLine(mixed)).toBe('')
})

it('qualifies a match only when a seat reported guessing', () => {
  const shown = show({ ...go(2, 18), stamp: { ability: 'Drone', at: 1 } })
  const reason = { word: 'go-around', basis: 'chose-it' } as const
  const said = () => render(<PlayersSaid shown={shown} />)
  const match = 'The arrows match, but not everyone was sure.'
  shown.reasons = [{ seat: 2, reason: { ...reason, feel: 'guessing' } }]
  expect(said()).toContain(match)
  shown.reading.sure = false
  expect(said()).not.toContain(match)
  shown.reading.sure = true
  shown.reasons[0]!.reason.feel = 'sure'
  expect(said()).not.toContain(match)
})

it('labels the saved group separately from the visitor', () => {
  const shown = show(go(1, 12), go(3, 12), go(5, 12))
  expect(render(<Paths shown={shown} world={world} />)).not.toContain('recorded round')
  const group = savedResults([shown]).split('aria-label="Saved answers"')
  expect(group[0]).not.toContain('recorded round')
  expect(group[1]).toContain('3 seats answered. 1 recorded round.')
})

it('counts each attempt and calls out a repeated round without claiming a cause', () => {
  const before = show(go(1, 12))
  const now: Shown = { ...show(go(2, 12), go(3, 12), go(4, 12)), kind: 'new-words', id: 'round-3', wording: 'Wait' }
  const html = render(<MemoryRouter><Compare world={world} before={before} now={now} control={null} alone /></MemoryRouter>)
  expect(html).toContain('1 person alone. 1 seat answered. 1 round.')
  expect(html).toContain('1 person alone. 3 seats answered. 1 round. You saw this round before.')
  expect(html).toContain('We cannot tell if the new words helped.')
})

it('names who drew each side when a recording stands beside a round drawn here', () => {
  const before = show(go(1, 12), go(2, 12), go(3, 12), go(4, 12), go(5, 12))
  const now: Shown = { ...show(go(2, 12)), kind: 'new-words', id: 'round-2', wording: 'Wait' }
  const recordings = { [before.id]: { people: 5, recordedOn: '2030-01-02', sawRoundBefore: false } }
  const html = render(<MemoryRouter><Compare world={world} before={before} now={now} control={null} alone recordings={recordings} /></MemoryRouter>)
  const [, first, second] = html.split('<section')
  expect(first).toContain('Recorded run, 5 people, Jan 2, 2030.')
  expect(first).not.toMatch(/person alone|live round/)
  expect(second).toContain('1 person alone.')
  expect(second).not.toContain('Recorded run')
})

it('shows all five plans in the table, with one next step', () => {
  const shown = show(...SEATS.map((seat, i) => go(seat, 10 + i * 12)))
  expect(shown.reading.groups).toHaveLength(5)
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const html = render(<MemoryRouter><Reveal shown={shown} world={world} alone action={<button className="button">Next</button>} /></MemoryRouter>)
  vi.unstubAllGlobals()
  expect(html.match(/scope="row"/g)).toHaveLength(5)
  expect(html).not.toContain('more plans')
  expect(html.match(/class="button"/g)).toHaveLength(1)
  expect(html).toContain('1 person alone. All five are you.')
})

it('does not draw the five faces for three answers or give the shared screen two main actions', () => {
  const shown = show(go(1, 12), go(2, 12), go(5, 12))
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const html = render(<MemoryRouter><Reveal shown={shown} world={world} big /></MemoryRouter>)
  vi.unstubAllGlobals()
  expect(html).not.toContain('class="crowd"')
  expect(html).toContain('3 seats answered. 1 live round.')
  expect(html.match(/class="button"/g)).toHaveLength(1)
  expect(html).not.toContain('coach marked')
})

it('uses the current practice on the card and ignores another room with the same round number', () => {
  const before = show(go(1, 12))
  const now: Shown = { ...before, id: 'round-3', sealHash: 'third', kind: 'new-words' }
  const card = { ...habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  const page = (roomId: string) => render(<CardView world={world} roomId={roomId} shown={now} line="Still open." card={card} alone />)
  vi.stubGlobal('history', { state: { usr: { step: 'example' } } })
  try {
    keep('duck-step-example', { room: { id: 'ours', shown: [before, now] } })
    expect(page('ours')).toContain('You saw this round before.')
    expect(page('another')).toContain('We do not know if you saw it before.')
  } finally {
    keep('duck-step-example', null)
    vi.unstubAllGlobals()
  }
})

it('keeps a late ability separate from a job nobody attempted', () => {
  const shown = show({ ...go(2, 18, 9), stamp: { ability: 'Drone', at: 1 } })
  expect(shown.reading).toMatchObject({ sure: true, owner: 'nobody', usedAbility: [2], arrivals: [{ cleared: false }] })
  expect(picture(shown)).not.toContain('data-empty-uniform')
  expect(summary(shown)).toContain('Seat 2 uses an ability after the first attacker goes in.')
  expect(lit(picture(shown))).toEqual([])
})

function savedResults(rounds: Shown[]) {
  const mine = { ...go(2, 12), path: [scene.players.find(p => p.seat === 2)!, { x: 12, y: 3 }] }
  const card = { ...habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  const session = { id: 'example', rounds, line: 'Still open.', savedAt: '', card }
  return render(<MemoryRouter initialEntries={['/saved']}><Results reply={{ session, mine, visitorToken: '' }} fault={null} /></MemoryRouter>)
}

it('keeps the visitor out of the three saved seats, including on earlier rounds', () => {
  const shown = show(go(1, 12), go(3, 12), go(5, 12))
  const html = savedResults([show(), { ...shown, id: 'round-2' }])
  expect(html).toContain('Saved answers')
  expect(html).not.toMatch(/first group/i)
  expect(html).not.toMatch(/first five/i)
  expect(html.match(/3 seats answered. 1 recorded round\./g)).toHaveLength(1)
  expect(html).toContain('Nobody answered. 1 recorded round.')
  expect(html).toContain('Seat 2 did not answer.')
  expect(html.match(/data-arrow=/g)).toHaveLength(4)
})

it.each([true, false])('shows one live caption on the coach screen, small = %s', small => {
  const now = show(go(1, 12), go(3, 12), go(5, 12))
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  try {
    const html = render(<MemoryRouter><CoachScreen small={small} slot="sample" busy={false} ticket={null} fault={null}
      send={vi.fn()} onNew={vi.fn()} view={{ phase: 'revealed', now, before: null, control: null }} /></MemoryRouter>)
    expect(html.match(/3 seats answered. 1 live round\./g)).toHaveLength(1)
  } finally { vi.unstubAllGlobals() }
})

it('names the first attacker on both the clock and the late answer', () => {
  const shown = show(go(3, 23, 9))
  expect(summary(shown)).toContain('Seat 3 reaches the spot after the first attacker goes in.')
  expect(render(<TimeStrip shown={shown} />)).toContain('First attacker 10 s')
})

it('keeps the missing answer warning on the big screen, saved page and card', () => {
  const shown = show(go(1, 12))
  shown.goals = [{ who: 'any', how: 'ignore', grade: 'best' }]
  shown.reading = readArrows(shown.answers, spot, shown.goals, 10)
  const card = { ...habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  const warning = '1 of 5 answered, too few to tell.'
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  try {
    const big = render(<MemoryRouter><Reveal shown={shown} world={world} big /></MemoryRouter>)
    expect.soft(big).toContain(warning)
    expect.soft(summary(shown)).toContain(warning)
    expect.soft(big).not.toMatch(/Nobody goes to that spot|Nobody took this job|The spot stays open|Nobody reaches the spot/)
    expect(big).not.toContain('coach marked')
    expect.soft(savedResults([shown])).toContain(warning)
    expect.soft(render(<CardView world={world} roomId="test" shown={shown} line="Still open." card={card} />)).toContain(warning)
  } finally { vi.unstubAllGlobals() }
})

it('a refused arrow is never called no answer', () => {
  const shown = show(go(1, 23), go(3, 23))
  shown.seats[1]!.state = 'refused'
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  try {
    for (const html of [
      render(<MemoryRouter><Reveal shown={shown} world={world} /></MemoryRouter>),
      render(<MemoryRouter><Compare now={{ ...shown, id: 'round-2' }} before={shown} control={null} world={world} alone={false} /></MemoryRouter>),
      savedResults([shown]),
    ]) {
      const text = html.replace(/<[^>]+>/g, '')
      expect(text).toMatch(/Seat 2(:|,) arrow refused\./)
      expect(text).not.toMatch(/Seats? 2[^.]*no answer/)
      expect(text).toMatch(/Seats? 4.*no answer/)
    }
  } finally { vi.unstubAllGlobals() }
})

const smoke = () => show({ ...go(2, 18), stamp: { ability: 'Smoke', at: 1 } })
const whySmoke = 'Seat 2 uses a smoke. A smoke does not find the alarm box.'

it('explains a smoke once on the reveal and leaves the empty spot open in replay', () => {
  const shown = smoke()
  expect(shown.reading.goalsMet).toEqual([true])
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const html = render(<MemoryRouter><Reveal world={world} shown={shown} alone /></MemoryRouter>)
  expect(resultTitle(shown)).toBe('1 arrow, 1 plan.')
  expect(html).toContain(`<p class="big-line">${whySmoke}</p>`)
  expect(html).not.toMatch(/has the job|spot is covered|uses an ability after/)
  expect(lit(picture(shown))).toEqual([])
  expect(coverageAt(shown, shown.entryAt)).toBe('Open')
})

it('refuses the job until the coach corrects the smoke, then credits the coach on the card', () => {
  const base = newRoom(madeUp)
  const shown = { ...smoke(), id: base.now.id }
  const room = { ...base, phase: 'revealed' as const, shown: [shown] }
  const plan = { ...suggestedLine(shown), type: 'finish' as const, roundId: shown.id, who: 'Seat 2' }
  expect(apply(room, 'coach', plan, { now: 0 })).toMatchObject({ refused: { field: 'leftOpen' } })
  const step = apply(readRound(room, shown.id, [2]), 'coach', plan, { now: 0 })
  if ('refused' in step) throw Error(step.refused.why)
  const view = viewFor('coach', step.room)
  if (view.phase !== 'finished') throw Error(view.phase)
  expect(view.line).toContain('Seat 2 checks it with a drone')
  const chat = cardText(view.line, view.card, step.room.shown[0]!)
  expect(chat).toContain('Seat 2 cleared it.')
  expect(chat).toContain('Our reading was that nobody cleared it.')
  expect(chat).not.toContain(whySmoke)
})
