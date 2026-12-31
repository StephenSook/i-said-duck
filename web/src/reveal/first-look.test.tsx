import { readFileSync } from 'node:fs'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the pages without a browser
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { readArrows } from '@duck/reader'
import type { Shown } from '@duck/contracts'
import { sample } from '../content.ts'
import { shipped } from '../habits/testing.ts'
import * as source from '../source/index.ts'
import { MATCH_ENDS } from '../source/matchEnd.ts'
import { newRoom, SEATS, viewFor } from '../local/room.ts'
import { Start } from '../routes/Start.tsx'
import { practice } from '../table/practice.ts'
import Practice from '../table/Practice.tsx'
import { TableView } from '../table/TableView.tsx'
import { practice as practiceContent } from '../local/courtyard.ts'
import { ourTurret } from '../us.ts'
import { LastLine, NewWords } from '../ui/CoachForms.tsx'
import { keep } from '../local/keep.ts'
import { finalLine, lastLine } from '../local/lines.ts'
import { FIRST_WORDS } from '../ui/Sentence.tsx'
import { GOALS } from '../ui/words.ts'
import { CardView } from './CardView.tsx'
import { Reveal } from './Reveal.tsx'
import { InLiveRoom } from '../local/inLiveRoom.ts'
import { cardText, goalLine, summary } from './say.ts'
import { drawCard } from './save.ts'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
afterEach(() => vi.unstubAllGlobals())

function round(place = 'The corner') {
  const data = new FormData()
  for (const seat of SEATS) data.set('place' + seat, place)
  const s = practice(data, sample)
  expect(s.scene.madeUp).toBe(true)
  s.wording = FIRST_WORDS
  s.goals = [GOALS[0]!.goal]
  return s
}

function reveal(s: Shown, big = false) {
  s.reading = readArrows(s.answers, s.notes.spot, s.goals, s.entryAt)
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  return render(<MemoryRouter><Reveal world={sample.world} shown={s} alone big={big} /></MemoryRouter>)
}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

it('offers the recording only for a listed solo or practice round, never in a live room', () => {
  const s = round()
  const label = 'What happened in this round'
  vi.stubGlobal('__CLIP_INDEX__', { madeUp: true, clips: {} })
  expect(reveal(s)).not.toContain(label)
  vi.stubGlobal('__CLIP_INDEX__', { madeUp: true, clips: {}, after: [s.scene.id] })
  expect(reveal(s)).toContain(label)
  expect(render(<MemoryRouter><Reveal shown={s} world={sample.world} group="Example" /></MemoryRouter>)).not.toContain(label)
  expect(render(<MemoryRouter><Reveal shown={s} world={sample.world} mine={1} /></MemoryRouter>)).not.toContain(label)
  expect(reveal(s, true)).not.toContain(label)
  expect(render(<MemoryRouter><InLiveRoom value><Reveal shown={s} world={sample.world} /></InLiveRoom></MemoryRouter>)).not.toContain(label)
  vi.stubGlobal('__CLIP_INDEX__', { madeUp: true, clips: {}, after: ['another'] })
  expect(reveal(s)).not.toContain(label)
})

it('labels a match recording without asking for it on reveal', () => {
  const s = round()
  s.scene = { ...s.scene, madeUp: false }
  const loadClips = vi.fn()
  const clipIndex = { madeUp: false, clips: {}, after: [s.scene.id] }
  const selected = vi.spyOn(source, 'selected', 'get').mockReturnValue({ content: sample, examples: [sample], data: shipped(), clipIndex, loadClips })
  const now = vi.spyOn(Date, 'now').mockReturnValue(MATCH_ENDS - 1)
  try {
    expect(reveal(s)).toContain('What they really did')
    now.mockReturnValue(MATCH_ENDS)
    expect(reveal(s)).not.toContain('What they really did')
    expect(loadClips).not.toHaveBeenCalled()
  } finally { selected.mockRestore(); now.mockRestore() }
})

it('offers a follow button only for seats with a path', () => {
  const shown = round()
  shown.answers.pop()
  const html = render(<TableView world={sample.world} shown={shown} at={0} onAt={vi.fn()} still />)
  const rows = html.split('<tbody>')[1]!.split('</tbody>')[0]!
  expect(rows.match(/<button class="toggle[^"]*" aria-label="Follow [1-4]" aria-pressed="false">/g)).toHaveLength(4)
  expect(rows).toContain('<th>5</th><td colSpan="3">No answer</td>')
})

it('the table never sounds certain when a drone is at the very edge of its reach', () => {
  const table = (x: number, coachReading?: Shown['coachReading']) => {
    const s = round()
    s.notes = { ...s.notes, spot: [{ x: 10, y: 0 }, { x: 16, y: 0 }, { x: 16, y: 6 }, { x: 10, y: 6 }] }
    s.entryAt = 2
    s.goals = [{ how: 'clear-with-ability', who: 'one', grade: 'best' }]
    s.answers = s.answers.slice(0, 3).map((a, i) => ({
      ...a, hold: undefined, leaveAt: 0, endLevel: 0, path: [{ x: (i ? 8.5 : x) - 5, y: 3 }, { x: i ? 8.5 : x, y: 3 }], stamp: { ability: i ? 'Smoke' : 'Drone', at: 1 },
    }) as typeof a)
    s.reading = readArrows(s.answers, s.notes.spot, s.goals, s.entryAt)
    expect(s.reading.sure).toBe(true)
    return text(render(<TableView world={sample.world} shown={coachReading ? { ...s, coachReading } : s} at={2} onAt={vi.fn()} still />))
  }
  const edge = table(7)
  expect(edge.match(/Too close to call/g)).toHaveLength(2)
  expect(edge).not.toMatch(/ Covered | Open \d|Time open|The spot (is|stays)/)
  expect(table(8.5)).toContain('Time open')
  expect(table(8.5)).not.toContain('Too close to call')
  expect(table(7, [1])).toContain('Seat 1')
  expect(table(7, [1])).not.toContain('Too close to call')
})

it('credits the same agent on the practice start and the table', () => {
  const content = practiceContent(ourTurret)
  const view = viewFor('coach', newRoom(content))
  if (view.phase !== 'writing') throw Error(view.phase)
  expect(content.scenes.map(s => s.approvedBy)).toEqual(['agent', 'agent', 'agent', 'agent'])
  const start = <Start content={content} slot="test" passing={false} onPass={vi.fn()}
    onGo={vi.fn()} onHabit={vi.fn()} view={view} fault={null} waiting={false} />
  for (const page of [start, <Practice key="table" />]) {
    const html = render(<MemoryRouter initialEntries={['/?habit=' + ourTurret]}>{page}</MemoryRouter>)
    expect(text(html)).toContain('An AI agent judged these rounds alike enough to compare. No person has checked them.')
  }
})

it('introduces the exercise right after the title', () => {
  const view = viewFor('coach', newRoom(sample))
  if (view.phase !== 'writing') throw Error(view.phase)
  const html = render(<MemoryRouter><Start content={sample} slot="test" passing={false} onPass={vi.fn()}
    onGo={vi.fn()} onHabit={vi.fn()} view={view} fault={null} waiting={false} /></MemoryRouter>)
  expect.soft(html.match(/<button [^>]*>[^<]+/g)?.map(b => b.split('>')[1])).toEqual(['Draw what you would do', 'Play the example', 'Use my words', 'Change the round'])
  expect.soft(html.slice(html.indexOf('Draw what you would do'), html.indexOf('Play the example')).includes('<select')).toBe(false)
  expect.soft(text(html)).not.toContain('patches')
  expect.soft(text(html)).toContain('Jan 10, 2030 to Apr 10, 2030')
  expect.soft(html.includes('>Alarm box, 30 of 50</text>')).toBe(true)
  expect(text(html.split('</h1>')[1]!).trim().slice(0, 160)).toMatch(/^For VALORANT coaches.*one sentence.*five players draw.*plans/i)
})

it('names only the clear and keeps the count and extra walkers', () => {
  const s = round()
  s.answers[3]!.stamp = { ability: 'Drone', at: 1 }
  const html = reveal(s)
  expect(s.reading.goalsMet).toEqual([true])
  expect(s.reading.seats).toHaveLength(5)
  for (const page of [html, reveal(s, true)]) {
    expect(text(page.split('</h1>')[0]!)).toContain('Seat 4 has the job.')
    expect(text(page.split('</h1>')[1]!).trim()).toMatch(/^5 arrows, 2 plans\./)
    expect(text(page)).not.toContain('One cleared it.')
  }
  expect(text(html)).toContain('Four more went too.')
  expect(html.includes('This matches')).toBe(false)
  expect(goalLine(s)).toContain('Four more went too.')
  expect(reveal(s, true).includes('asked for')).toBe(false)
})

it.each([[1, 'Everybody kept clear.'], [2, 'Nobody spent anything here.']] as const)('does not call a met goal an empty job, goal %i', (index, title) => {
  const s = round('Long gate')
  s.goals = [GOALS[index]!.goal]
  const html = reveal(s)
  expect(text(html.split('</h1>')[0]!)).toContain(title)
  expect(text(html.split('</h1>')[1]!).trim()).toMatch(/^5 arrows, 2 plans\./)
  expect(html).toContain('>The spot<')
  expect(html).not.toMatch(/data-empty-uniform|Nobody took this job|They kept clear|Nobody used one|Nobody goes to that spot/)
})

it('describes the marked alternative when all five stay and save their abilities', () => {
  const s = round('Stay here')
  s.goals = [GOALS[1]!.goal, GOALS[2]!.goal]
  const html = reveal(s)
  expect(text(html.split('</h1>')[1]!).trim()).toMatch(/^You asked for no abilities here. Nobody used one./)
})

it('distinguishes walking in from clearing, and keeps the shared reason for missing seats', () => {
  const s = round()
  // They were all in time. What was missing is the ability.
  expect(text(reveal(s))).toContain('You asked for one. Five went. Nobody used an ability there.')
  s.answers.pop()
  s.goals = [GOALS[1]!.goal]
  expect(text(reveal(s).split('</h1>')[1]!).trim()).toMatch(/^4 of 5 answered, too few to tell\./)
})

it('uses the worried drawings and no arrow count for five holds', () => {
  const s = round('Stay here')
  const html = reveal(s)
  expect(summary(s)).toMatch(/^Nobody moved\./)
  expect(text(html.split('</h1>')[0]!)).toContain('Nobody moved.')
  expect(html.includes('class="five"')).toBe(true)
  expect(html.includes('class="crowd"')).toBe(false)
  expect(html.includes('Nobody took this job.')).toBe(true)
})

it('explains the split by ability beside the count and in the rows', () => {
  const s = round()
  s.answers[3]!.stamp = { ability: 'Drone', at: 1 }
  const html = reveal(s)
  expect(s.reading.groups).toHaveLength(2)
  expect(text(html.split('</h1>')[1]!.split('<table')[0]!)).toMatch(/What counts as one plan\?.*way in.*time.*ability/)
  expect(text(html.split('<tbody>')[1]!.split('</tbody>')[0]!)).toMatch(/No ability.*Drone/)
})

it('names opposite ways in even when place and finish time agree', () => {
  const s = round()
  s.answers = s.answers.slice(0, 2)
  for (const a of s.answers) {
    const end = a.path.at(-1)!
    a.path = [{ x: end.x + (a.seat === 1 ? -15 : 15), y: end.y }, end]
  }
  const html = reveal(s)
  expect(s.reading.groups).toHaveLength(2)
  expect(text(html.split('<tbody>')[1]!.split('</tbody>')[0]!)).toMatch(/from left.*from right/i)
})

it('gives each arrow one time: the map, the table and the strip agree', () => {
  const html = reveal(round())
  expect(text(html.split('class="reveal-map')[1]!.split('</svg>')[0]!)).toContain('4 at 4 s')
  expect(text(html.split('<table')[1]!.split('</table>')[0]!)).toMatch(/There at.*4 to 6 s/)
  expect(text(html)).toContain('Seat 4 is there first, at 4 s')
})

it('labels the place on the map even at the spot', () => {
  const html = reveal(round())
  expect(html.split('class="reveal-map')[1]!.split('</svg>')[0]!.includes('>The corner</text>')).toBe(true)
})

it('labels open ground and distinguishes nearby stops with the same name', () => {
  const s = round()
  s.answers = s.answers.slice(0, 3)
  for (const a of s.answers) {
    const x = a.seat === 1 ? 37 : a.seat === 2 ? 43 : 7
    a.path = [{ x, y: 16 }, { x, y: 19 }]
  }
  const html = reveal(s)
  expect(s.reading.groups).toHaveLength(3)
  expect.soft(html.split('class="reveal-map')[1]!.split('</svg>')[0]!).toContain('>Open ground</text>')
  expect(text(html.split('<tbody>')[1]!.split('</tbody>')[0]!)).toMatch(/The corner.*left.*The corner.*right/)
})

it('does not call a new scene the first round', () => {
  const s = round()
  s.kind = 'new-words'
  expect(reveal(s).includes('Your first look in this session.')).toBe(false)
})

it('suggests an answering seat with an ability, then the first arrival', () => {
  const s = round()
  const words = () => {
    s.reading = readArrows(s.answers, s.notes.spot, s.goals, s.entryAt)
    const html = render(<MemoryRouter><NewWords world={sample.world} slot="test" old={s} rounds={[s]}
      fault={null} busy={false} onGo={vi.fn()} /></MemoryRouter>)
    if (s.answers.length) expect(html).toMatch(/type="radio"[^>]*checked[^<]*<[^>]+>Say who/)
    return html.split('<textarea')[1]!.split('</textarea>')[0]!
  }
  s.answers[4]!.stamp = { ability: 'Drone', at: 1 }
  expect(words()).toContain('Seat 5, clear')
  s.answers.pop()
  expect(words()).toContain('Seat 4, clear')
  s.answers = []
  expect(words()).not.toMatch(/Seat \d/)
})

const css = readFileSync(new URL('../ui/frame.css', import.meta.url), 'utf8')
it('uses the night palette on the five and the normal text colour on table headings', () => {
  expect.soft(css).toMatch(/\.on-night :is\([^)]*\.five[^)]*\) \[fill="#2b2a7c"\] \{ fill: var\(--color-deep-sky\)/)
  const how = readFileSync(new URL('../ui/how.css', import.meta.url), 'utf8')
  expect.soft(how).toContain('.how-tests thead {')
  expect.soft(how).not.toMatch(/\.how-tests thead \{[^}]*color:/)
  expect.soft(css).toMatch(/\.start-in \.main-button \{[^}]*border-radius: 24px/)
})
it('leaves no stand-alone demonstration label on the shared screen', () => {
  const page = readFileSync(new URL('../routes/Together.tsx', import.meta.url), 'utf8')
  expect(page).toContain('Demonstration. Empty seats have no answer.')
  expect(page.includes("'Demonstration.'")).toBe(false)
})
it('keeps the solo lock sticky during the drawing hint', () => {
  expect(css.match(/\.solo [^{]*\.lock-bar[^{]*\{[^}]*position: sticky/)?.[0]).toBeTruthy()
})
it('gives the retry action a visible place on laptop screens', () => {
  expect(css.match(/\.retry[^{]*\{[^}]*position: sticky/)?.[0]).toBeTruthy()
})
it('a card edit kept only in memory shows the warning even after reopening the form', () => {
  const slot = 'duck-line-made-up'
  const s = round()
  const store = { setItem: vi.fn(() => {}), removeItem: vi.fn() }
  vi.stubGlobal('sessionStorage', store)
  const form = () => render(<LastLine world={sample.world} slot={slot} shown={s} fault={null} busy={false} onGo={vi.fn()} onBack={vi.fn()} />)
  expect(form()).not.toContain('Not saved')
  store.setItem.mockImplementationOnce(() => { throw Error('full') })
  expect(keep(slot, { leftOpen: true })).toBe(false)
  expect(form()).toContain('Not saved')
  expect(keep(slot, { leftOpen: false })).toBe(true)
  expect(form()).not.toContain('Not saved')
})

it('the saved picture leaves room for the full plan when the notes are old', async () => {
  const s = round()
  s.habit = { ...s.habit, state: 'dead' }
  const card = { ...s.habit, leftOpen: false, who: 'Seat 1', when: 'before anyone goes in', withWhat: 'a flash', skipIf: 'they move the box to the other side of the gate' }
  const line = lastLine(card, s.habit, s)
  const plan = finalLine(card)
  expect(plan).toContain('a flash')
  expect(cardText(line, card, s)).toContain(plan)
  const lines: [string, number][] = []
  let map = 0
  const g = new Proxy({
    measureText: (text: string) => ({ width: text.length * 20 }),
    fillText: (text: string, _: number, y: number) => lines.push([text, y]),
    translate: (_: number, y: number) => { map ||= y },
  }, { get: (target, key) => Reflect.get(target, key) ?? vi.fn() })
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => g }) })
  const canvas = await drawCard(sample.world, 'These notes are old', line, card, s)
  expect(lines.map(([text]) => text).join(' ')).toContain(plan)
  expect(lines.find(([text]) => text.includes('gate'))![1]).toBeLessThan(map)
  expect(lines.at(-1)![1]).toBeLessThan(canvas.height)
})

it('labels the habit beside both counts and signs the saved canvas', async () => {
  const s = round()
  const card = { ...s.habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  const html = render(<CardView world={sample.world} roomId="test" shown={s} line="Still open." card={card} />)
  expect.soft(text(html).match(/still open|nobody has the job/gi)).toHaveLength(1)
  expect.soft(text(html)).toContain('Do they still do this?')
  expect.soft(text(html)).toContain('Answers you would be happy with')
  expect.soft(html.match(/<button [^>]*class="button"/g)).toHaveLength(1)
  expect.soft(html).toContain('>Copy for team chat</button>')
  const lines: string[] = []
  const g = new Proxy({ measureText: () => ({ width: 1 }), fillText: (line: string) => lines.push(line) },
    { get: (target, key) => Reflect.get(target, key) ?? vi.fn() })
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() }, createElement: () => ({ getContext: () => g }) })
  await drawCard(sample.world, 'Still open', 'Still open.', card, s)
  for (const c of [card.early, card.later]) {
    const count = c.hits + ' of ' + c.rounds
    const row = html.split('<li>').find(row => row.includes(count))?.split('</li>')[0]
    expect.soft(row).toContain(s.habit.team)
    expect.soft(lines.find(line => line.includes(count))).toContain(s.habit.team)
  }
  expect(lines.join(' ')).toContain('I Said Duck')
})
it('removes the ring only from passive heading targets', () => {
  expect(css.match(/h1\[tabindex="-1"\][^{]*\{[^}]*outline: none/)?.[0]).toBeTruthy()
})
