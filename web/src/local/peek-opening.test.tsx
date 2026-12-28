import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check the map without a browser
import { expect, test } from 'vitest'
import { madeUp } from '../content.ts'
import { files } from '../habits/testing.ts'
import { Opening } from '../reveal/Opening.tsx'
import { seasonOf } from '../source/season.ts'
import { nice } from '../ui/words.ts'
import { MAX_OPENING_ROUNDS } from './peek-opening.ts'

const { world } = madeUp
const { scene, habitId, spot } = madeUp.scenes[0]!
const source = madeUp.habits.find(h => h.id === habitId)!
const habit = { ...source, boxes: source.boxes.filter(b => b.part === 'early') }
const props = { scene, habit, spot, world, label: 'The spot is near the corner.' }
const players = scene.players.filter(p => p.ours).map(({ x, y }) => ({ x, y }))
const rounds = [
  { players, device: { x: 37, y: 8 } },
  { players: madeUp.scenes[1]!.scene.players.filter(p => p.ours).map(({ x, y }) => ({ x, y })), device: { x: 40, y: 19 } },
]

test('the map keeps its description and hides the drawn numbers from screen readers', () => {
  for (const pictures of [rounds, []]) {
    for (const play of [true, false]) {
      const html = render(<Opening {...props} play={play} rounds={pictures} />)
      expect(html).toMatch(/<svg[^>]*aria-hidden="true"/)
      expect(html).toContain(`<div role="img" aria-label="${props.label}">`)
    }
  }
})

test('the first picture shows the miss, five seats and no running total', () => {
  expect(scene.madeUp).toBe(true)
  expect(habit.boxes[0]!.hit).toBe(false)
  const html = render(<Opening {...props} play rounds={rounds} />)
  expect(html).toContain('First 2 made-up rounds')
  expect(html.match(/data-dot=/g)).toHaveLength(5)
  expect(html).toContain('translate(37 8)')
  expect(html).not.toMatch(/data-stood|of \d+ rounds/)
})

test('a still opening shows the last picture with the whole count', () => {
  const html = render(<Opening {...props} play={false} rounds={rounds} />)
  expect(html).toContain('data-opening="still"')
  expect(html).toContain('translate(40 19)')
  expect(html).toContain(`>${nice(habit.ability)}, ${habit.early.hits} of ${habit.early.rounds}</text>`)
  expect(html).toContain('aria-hidden="true"')
})

test('missing pictures leave the practice scene and the full result', () => {
  const moving = render(<Opening {...props} play rounds={[]} />)
  expect(moving).toContain('data-stood=')
  expect(moving).not.toMatch(/data-device|First \d|of \d+ rounds/)
  const html = render(<Opening {...props} play={false} rounds={[]} />)
  expect(html).toContain(`>${nice(habit.ability)}, ${habit.early.hits} of ${habit.early.rounds}</text>`)
  expect(html).toContain('>E<')
  expect(html).not.toMatch(/data-device|First \d/)
})

test('no device is drawn for an explicit non-use', () => {
  const html = render(<Opening {...props} play={false} rounds={[{ players, device: null }]} />)
  expect(html.match(/data-dot=/g)).toHaveLength(5)
  expect(html).not.toContain('data-device')
})

function sample() {
  const { pond, ...rest } = files()
  const pictures = habit.boxes.slice(0, MAX_OPENING_ROUNDS + 1).map(({ date, match, roundNumber, hit }) => ({
    date, match, roundNumber, players, device: hit ? { x: 40, y: 19 } : { x: 37, y: 8 },
  }))
  const opening = { habitId, rounds: pictures.slice(0, MAX_OPENING_ROUNDS) }
  return { ...rest, world, scenes: madeUp.scenes, places: { madeUp: true, places: madeUp.places },
    habits: { madeUp: true, habits: pond.habits, opening }, extra: pictures.at(-1)! }
}

test('the season loader matches the first rounds by date, including misses, even out of order', () => {
  const { extra, ...set } = sample()
  const { opening } = set.habits
  const expected = [...opening.rounds]
  set.habits.habits[0]!.boxes.reverse()
  opening.rounds.reverse()
  expect(seasonOf(set).opening?.rounds).toEqual(expected)
  opening.rounds.push(extra)
  expect(() => seasonOf(set)).toThrow()
})

test('a shorter run must start at the beginning and have all five positions', () => {
  const { extra, ...set } = sample()
  const { rounds } = set.habits.opening
  rounds.length = 2
  expect(seasonOf(set).opening?.rounds).toHaveLength(2)
  rounds[0] = extra
  expect(() => seasonOf(set)).toThrow()
  rounds[0] = { ...sample().habits.opening.rounds[0]!, players: players.slice(1) }
  expect(() => seasonOf(set)).toThrow()
})

test('the season refuses a moved device, off-map positions, extra fields and unrounded points', () => {
  const { extra: _extra, ...set } = sample()
  const first = set.habits.opening.rounds[0]!
  expect(seasonOf(set).opening).toBeDefined()
  for (const device of [{ x: 40, y: 19 }, { x: world.size.w + 1, y: 8 }, { x: 37, y: 8, other: true }, { x: 37.1, y: 8 }]) {
    first.device = device
    expect(() => seasonOf(set)).toThrow()
  }
})
