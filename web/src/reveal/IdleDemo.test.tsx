import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the actual map without a browser
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { line } from '../map/MapView.tsx'
import { after, before, world } from '../story/example.ts'
import { Example, exampleAt } from './IdleDemo.tsx'
import { countPlans, jobLine } from './say.ts'

const clock = vi.hoisted(() => ({ time: 0, still: false }))
vi.mock('../ui/motion.ts', () => ({
  useStill: () => clock.still,
  useClock: (_on: boolean, end: number, still: boolean) => [still ? end : clock.time],
}))

function frame(time: number, still = false) {
  Object.assign(clock, { time, still })
  const html = renderToStaticMarkup(<Example />)
  expect(html).toContain('data-made-up="true" aria-hidden="true"')
  expect(html).toContain('>Example<')
  expect(html).toContain(line(world.walls[0]!) + 'Z')
  expect(html).not.toMatch(/You|Recorded|<button|<audio|<input/)
  return html
}

it('draws both sets in order, shows each result, and holds the last picture', () => {
  for (const start of [0, 8]) {
    for (let n = 0; n <= 5; n++) {
      const html = frame(start + (n ? 0.9 + n * 0.8 : 0))
      expect(html.match(/data-arrow=/g) ?? []).toHaveLength(n)
      expect(html).not.toContain('5 arrows,')
      expect(html).not.toContain('has the job.')
    }
  }
  expect(frame(0)).toContain(before.wording)
  expect(frame(6)).toContain(jobLine(before))
  expect(frame(6)).toContain(countPlans(before.reading))
  expect(frame(8)).toMatch(/<del>.*Somebody<\/del>.*<ins>.*Seat 2,<\/ins>/)
  expect(frame(10)).toContain(after.wording)
  expect(frame(14)).toMatch(/big-words[^>]*>Seat 2 has the job\.<\/p><p[^>]*>5 arrows, 5 plans\./)
  expect(frame(15)).toEqual(frame(14))
  expect(frame(14)).toContain('made up')
})

it('shows both finished pictures in order immediately with reduced motion', () => {
  const html = frame(0, true)
  expect(html.match(/data-arrow=/g)).toHaveLength(10)
  expect(html).toContain(before.wording)
  expect(html).toContain(after.wording)
  expect(html.indexOf(before.wording)).toBeLessThan(html.indexOf(after.wording))
  for (const time of [6, 14]) {
    const result = frame(time).match(/<p class="big-words[^>]*>.*?<\/p><p[^>]*>.*?<\/p>/)![0]
    expect(html).toContain(result)
  }
})

it('uses the two made-up rounds from the story itself', () => {
  expect(world.madeUp && before.scene.madeUp && after.scene.madeUp).toBe(true)
  expect(exampleAt(0).shown).toBe(before)
  expect(exampleAt(8).shown).toBe(after)
})

it('gives the dialog one description for the whole example, even on pause', () => {
  const text = ['Made up.', before.wording, jobLine(before), countPlans(before.reading),
    after.wording, jobLine(after), countPlans(after.reading)].join(' ')
  for (const time of [0, 8, 14]) {
    Object.assign(clock, { time, still: false })
    const html = renderToStaticMarkup(<MemoryRouter><Example onClose={vi.fn()} /></MemoryRouter>)
    const id = html.match(/<dialog aria-label="Example" aria-describedby="([^"]+)"/)?.[1]
    expect(id).toBeTruthy()
    expect(html.includes('id="' + id + '">' + text + '</p>')).toBe(true)
    expect(html).toContain('aria-hidden="true" class="example-play"')
    expect(html).not.toContain('aria-live')
  }
  clock.time = 0
  const paused = renderToStaticMarkup(<MemoryRouter><Example paused onClose={vi.fn()} /></MemoryRouter>)
  expect(paused.match(/data-arrow=/g)).toHaveLength(10)
  expect(paused).toContain(text)
  expect(paused).toContain('Try it yourself')
  expect(paused).toContain('href="/#tour"')
  expect(paused).not.toContain('>Pause<')
})

it('plays through the last recorded try without claiming a visitor drew', () => {
  const source = { people: 5, recordedOn: '2030-01-02', sawRoundBefore: false }
  const rounds = [before, after, before].map((shown, i) => ({ ...source, sawRoundBefore: i === 2, shown: { ...shown, id: String(i) } }))
  Object.assign(clock, { time: 22, still: false })
  const html = renderToStaticMarkup(<Example recording={{ world, rounds }} />)
  expect(html.includes('Recorded run, not you')).toBe(true)
  expect(html.includes('3 rounds. They saw this round before.')).toBe(true)
  expect(html.includes(before.wording)).toBe(true)
  expect(html.match(/data-arrow=/g)).toHaveLength(5)
  expect(html).not.toMatch(/You skipped|data-dot="You"/)
})

it('ends on the coach card for the last round, including a recorded miss', () => {
  Object.assign(clock, { time: 17, still: false })
  const example = renderToStaticMarkup(<Example />)
  expect(example.includes('Seat 2 checks it with a drone, before anyone goes in. Skip it if you see it is not there.')).toBe(true)
  clock.still = true
  expect(renderToStaticMarkup(<Example />)).toEqual(example)
  const rounds = [after, before].map(shown => ({ shown, people: shown.answers.length, recordedOn: '2030-01-02', sawRoundBefore: false }))
  const missed = renderToStaticMarkup(<Example recording={{ world, rounds }} />)
  expect(missed).toContain(`${rounds.length} rounds.`)
  expect(missed).toContain('Still open: nobody has this job.')
  expect(missed).not.toContain('Seat 2 checks it')
})
