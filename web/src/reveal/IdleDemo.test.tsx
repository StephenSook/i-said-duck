import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- inspect the actual map without a browser
import { expect, it, vi } from 'vitest'
import { Example } from './IdleDemo.tsx'
import { sample } from '../content.ts'
import { line } from '../map/MapView.tsx'

const clock = vi.hoisted(() => ({ time: 0, still: false }))
vi.mock('../ui/motion.ts', () => ({
  useStill: () => clock.still,
  useClock: (_on: boolean, end: number, still: boolean) => [still ? end : clock.time],
}))

it('shows the bundled map, five separate drawings, then the same result as the still', () => {
  expect(sample.world.madeUp).toBe(true)
  expect(sample.scenes[0]!.scene.madeUp).toBe(true)
  function frame(time: number, still = false) {
    Object.assign(clock, { time, still })
    const html = renderToStaticMarkup(<Example />)
    expect(html).toContain('data-made-up="true" aria-hidden="true"')
    expect(html).toContain('>Example<')
    expect(html).toContain('Somebody clear the alarm box before we go in.')
    expect(html).toContain(line(sample.world.walls[0]!) + 'Z')
    expect(html).not.toMatch(/You|Recorded|<button|<audio|<input/)
    return html
  }
  for (let n = 0; n <= 5; n++) {
    const html = frame(n ? 0.9 + n * 0.8 : 0)
    expect(html.match(/data-arrow=/g) ?? []).toHaveLength(n)
    expect(html).not.toContain('5 arrows,')
    expect(html).not.toContain('has the job.')
  }
  const reveal = frame(6)
  expect(reveal).toContain('5 arrows, 5 plans.')
  expect(reveal).toMatch(/big-words[^>]*>Seat 2 has the job\.<\/p><p[^>]*>5 arrows, 5 plans\./)
  expect(frame(0, true)).toEqual(reveal)
})
