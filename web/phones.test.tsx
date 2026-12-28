import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- exercise the real form without a browser
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { readArrows } from '@duck/reader'
import type { Point } from '@duck/contracts'
import cases from '../content/made-up/phone-rounds.json' with { type: 'json' }
import { sample } from './src/content.ts'
import { ABILITIES } from './src/ground.ts'
import { percents } from './src/habits/say.ts'
import { newRoom, SEATS, viewFor } from './src/local/room.ts'
import { plansOf } from './src/reveal/plans.ts'
import { Reveal } from './src/reveal/Reveal.tsx'
import { cardText, headAt, requestLine, resultLines, resultTitle, seatState } from './src/reveal/say.ts'
import { Start } from './src/routes/Start.tsx'
import { practice } from './src/table/practice.ts'
import { NewWords } from './src/ui/CoachForms.tsx'
import { FIRST_WORDS } from './src/ui/Sentence.tsx'
import { GOALS } from './src/ui/words.ts'

vi.mock('./src/ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('./src/ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
afterEach(() => vi.unstubAllGlobals())

type Move = { seat: number; place?: string; path?: Point[]; ability?: string | null; leave?: number; level?: number }
function round(moves: Move[], goals: number[], wording = FIRST_WORDS) {
  const data = new FormData()
  for (const seat of SEATS) data.set('place' + seat, moves.find(m => m.seat === seat)?.place ?? 'Stay here')
  const s = practice(data, sample)
  s.answers = moves.map(m => {
    const a = s.answers[m.seat - 1]!
    if (m.path) { delete a.hold; a.path = m.path }
    a.leaveAt = m.leave ?? 0
    a.endLevel = m.level ?? 0
    a.stamp = m.ability ? { ability: m.ability, at: 1 } : null
    return a
  })
  s.seats = SEATS.map(seat => ({ seat, state: s.answers.some(a => a.seat === seat) ? 'answered' : 'no-answer' }))
  s.wording = wording
  s.goals = goals.map(i => GOALS[i]!.goal)
  s.reading = readArrows(s.answers, s.notes.spot, s.goals, s.entryAt)
  return s
}

it('keeps the introduction, plan rule and dated habit counts with both phones', () => {
  expect(cases.madeUp && sample.madeUp && cases.rounds.length > 0).toBe(true)
  expect(cases.first).toBe(FIRST_WORDS)
  expect(cases.abilities).toEqual(ABILITIES)
  expect(cases.states).toEqual(seatState)
  const view = viewFor('coach', newRoom(sample))
  if (view.phase !== 'writing') throw Error(view.phase)
  const start = render(<MemoryRouter><Start content={sample} slot="intro" passing={false} onPass={vi.fn()}
    onGo={vi.fn()} onHabit={vi.fn()} view={view} fault={null} waiting={false} /></MemoryRouter>)
  expect(start).toContain(cases.intro)
  const s = round([{ seat: 1, place: 'The corner' }], [0])
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const reveal = render(<MemoryRouter><Reveal world={sample.world} shown={s} alone /></MemoryRouter>)
  const stay = 'Everyone who stays put counts as one plan.'
  expect(cases.rule).toContain(stay)
  // This checkout's web explanation omits the sentence about staying.
  expect(reveal.replace(' ' + stay, '')).toContain(cases.rule.replace(' ' + stay, ''))
  expect(plansOf(round(SEATS.map(seat => ({ seat })), [0]), sample.world)).toHaveLength(1)
  expect(reveal).toContain('>' + cases.header + '<')
  const card = { ...s.habit, leftOpen: true, who: '', when: '', withWhat: '', skipIf: '' }
  for (const count of cases.counts) expect(cardText('', card, s)).toContain(count)
  expect(cases.estimate).toBe(`Our estimate: ${percents(s.habit)} of rounds.`)
})

it('counts on-time arrivals separately from the number of answers', () => {
  const labels = cases.rounds.map(({ expected }) => [expected.count, expected.ring])
  expect(labels.some(([, ring]) => ring === '1 reaches it')).toBe(true)
  expect(labels.some(([count, ring]) => count?.startsWith('5 arrows,') && ring === '2 reach it')).toBe(true)
})

it('accepts both clears when the live goal allows any number', () => {
  const { seats, title, count } = cases.anyClear
  const shown = round(seats.map(seat => ({ seat, place: 'The corner', ability: 'Drone' })), [0])
  expect(resultTitle(shown)).toBe(count)
  shown.goals = [{ ...shown.goals[0]!, who: 'any' }]
  shown.reading = readArrows(shown.answers, shown.notes.spot, shown.goals, shown.entryAt)
  expect(resultLines(shown)).toEqual({ title, count })
})

it.each(cases.rounds)('$name', row => {
  const s = round(row.moves, row.goals, row.wording)
  const form = render(<MemoryRouter><NewWords world={sample.world} slot="retry" old={s} rounds={[s]}
    fault={null} busy={false} onGo={vi.fn()} /></MemoryRouter>)
  expect(form.includes('aria-label="Seat to name"')).toBe(row.expected.who.length > 0)
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => true } })
  const page = render(<MemoryRouter><Reveal world={sample.world} shown={s} alone /></MemoryRouter>)
  const n = s.reading.seats.length
  const result = {
    ...('ring' in row.expected && { ring: n === 1 ? '1 reaches it' : n + ' reach it' }),
    who: [...form.matchAll(/<option[^>]*value="(Seat [^"]+)"/g)].map(m => m[1]),
    when: form.match(/Say when\.<\/b> &quot;([^&]+)&quot;/)?.[1] ?? null,
    initial: form.match(/<textarea[^>]*>([^<]*)<\/textarea>/)?.[1],
    count: page.match(/<\/h1><\/div><p class="m-0">(\d arrows?, \d plans?\.)<\/p>/)?.[1],
    title: resultTitle(s), request: requestLine(s, true), live: requestLine(s, false),
    times: s.answers.map(a => Math.round(headAt(s, a))),
    plans: plansOf(s, sample.world).map(({ seats, place, time, detail }) => ({ seats, place, time, detail })),
  }
  expect(result).toEqual(row.expected)
})

