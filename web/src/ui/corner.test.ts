import { readFileSync, readdirSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { watchIdle } from './loops.ts'

const root = new URL('../', import.meta.url)
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .map(path => path.replaceAll('\\', '/'))
  .filter(path => /\.(css|[jt]sx?|svg)$/.test(path) && !/\.(test|spec)\./.test(path))
  .map(path => ({ path, code: readFileSync(new URL(path, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))

// List the actual loop declarations, including duplicates. A second loop in an approved file needs a check too.
function inventory(path: string, code: string) {
  const found: string[] = []
  const signals = /\binfinite\b|\brepeat\s*:\s*(?:-1|Infinity)|\.repeat\(\s*-1|\biterations\s*:\s*Infinity|repeatCount\s*=\s*["']indefinite|\banimate-(?:pulse|spin|ping|bounce)\b|\.ticker\.add|\b(?:setInterval|requestAnimationFrame|setTimeout)\s*\(/g
  for (const match of code.matchAll(signals)) {
    const before = code.slice(0, match.index)
    const selector = before.split(/[{}]/).at(-2)?.trim()
    const loop = /animation:\s*([\w-]+)\s+([\d.]+)s[^;{}]*$/.exec(before)
    if (match[0] === 'infinite' && loop && selector?.includes('[data-live]') && code.startsWith('infinite var(--idle-state, running)', match.index) && Number(loop[2]) >= 4 && Number(loop[2]) <= 8)
      found.push(path + ' ' + loop[1])
    else found.push(path + ' ' + match[0])
  }
  return found
}

it('every idle loop uses the visible drawing and lasts 4 to 8 seconds', () => {
  expect(files.flatMap(({ path, code }) => inventory(path, code)).sort()).toEqual([
    'art/life.css scene-blink', 'art/life.css scene-nod', 'art/life.css scene-brow', 'art/life.css scene-arm', 'art/life.css scene-nod',
    'ui/frame.css sway', 'ui/frame.css blink', 'ui/frame.css nod',
    'motion/Story.tsx repeat: -1',
    // A connection timer, a deadline clock, two finite clocks and a wheel gesture, none of them idle drawings.
    'net/dial.ts setInterval(', 'routes/Coach.tsx setInterval(',
    // A coach's early reveal retries only while the same round stays open.
    'local/link.ts setTimeout(',
    // The offline cutoff checks the wall clock until the last match day.
    'source/matchEnd.ts setTimeout(',
    // Wakes at the next live key's expiry. Stops when none are left.
    'local/liveTicket.ts setTimeout(',
    // An open page with match files asks every five minutes if it may keep them. It waits three seconds between its two questions.
    'source/stillOpen.ts setInterval(', 'source/stillOpen.ts setTimeout(',
    // One frame and one turn, so the words that say a round is playing are painted before it runs.
    'routes/Cheat.tsx requestAnimationFrame(', 'routes/Cheat.tsx setTimeout(',
    // One-shot waits and timeouts. Check a new timer in case it starts itself again.
    ...['main.tsx', 'main.tsx', 'net/dial.ts', 'net/dial.ts', 'habits/useHabits.ts', 'local/liveRoom.ts', 'local/liveTicket.ts', 'reveal/idle.ts',
      'routes/Tour.tsx', 'routes/Tour.tsx',
      'local/peekRoom.ts', 'local/session.ts', 'local/wire.ts', 'motion/Story.tsx', 'reveal/Opening.tsx', 'reveal/save.ts', 'source/season-start.tsx'].map(path => path + ' setTimeout('),
    ...['reveal/PlayBack.tsx', 'ui/motion.ts', 'story/useWheel.ts'].flatMap(path => Array(2).fill(path + ' requestAnimationFrame(')),
    // One frame after words, room or text size change. What it changes does not ask for another.
    'ui/fit.ts requestAnimationFrame(',
  ].sort())
  const footer = files.find(file => file.path === 'motion/Story.tsx')!.code.split('function PeekFooter')[1]
  expect(footer).toMatch(/if \(!idle\) return[\s\S]*paused: true[\s\S]*watchVisible\(node,[\s\S]*loop\.pause\(\)/)
  expect(files.find(file => file.path === 'motion/Kit.tsx')!.code).toContain('setPaused(!paused)')
  for (const path of ['art/Scene.tsx', 'art/Drawing.tsx'])
    expect(files.find(file => file.path === path)?.code, path).toContain('ref={watchIdle}')
})

it('flags an unguarded copy, a bad duration and a script loop', () => {
  expect(inventory('x', '.face { animation: blink 6s infinite } [data-live] b { animation: blink 3s infinite var(--idle-state, running) } gsap.to(a, { repeat: -1 })'))
    .toEqual(['x infinite', 'x infinite', 'x repeat: -1'])
})

it('keeps text left and smooth scrolling in the story', () => {
  expect(files.filter(({ path, code }) =>
    /text-?align\s*:\s*["']?(center|right|end|justify)|\btext-(center|right|end|justify)\b/i.test(code) ||
    (!path.startsWith('story/') && /['"]smooth['"]|scroll-(?:behavior:\s*smooth|smooth)|\buseWheel\(/.test(code)),
  ).map(file => file.path)).toEqual([])
})

it('keeps a home link with a separate wordmark and a scroll state', () => {
  const bar = files.find(file => file.path === 'ui/Bar.tsx')!.code
  expect(bar).toContain('aria-label="I Said Duck, first page"')
  expect(bar).toContain('<span>I Said Duck</span>')
  expect(bar).toContain('data-small')
})

it('the home link scrolls with the page and its whole hit area stays usable', () => {
  const css = files.find(file => file.path === 'ui/frame.css')!.code
  expect.soft(css).toMatch(/\.bar\s*\{[^}]*position:\s*relative/)
  expect.soft(css).toMatch(/\.logo\[data-small\]\s*\{[^}]*width:\s*48px/)
  expect(css).not.toMatch(/\.logo\[data-small\]\s*\{[^}]*clip-path/)
})

it('the top of the viewport includes the story navigation', () => {
  const story = files.find(file => file.path === 'story/story.css')!.code
  expect(story).toMatch(/\.tale \.bar-end\s*\{[^}]*position:\s*sticky/)
  expect(files.filter(({ path, code }) => path.endsWith('.css') && /html[^{}]*\{[^}]*scroll-padding-top:/.test(code))
    .map(file => file.path)).toEqual([])
})

it('a hidden tab cannot start or restart a drawing, even when visibility events arrive out of order', () => {
  const tab = Object.assign(new EventTarget(), { hidden: true })
  let show: (ratio: number) => void
  let live = false
  const node = { toggleAttribute: (_: string, value: boolean) => { live = value } }
  vi.stubGlobal('document', tab)
  vi.stubGlobal('IntersectionObserver', class {
    constructor(report: (entries: object[]) => void) {
      show = ratio => report([{ isIntersecting: true, intersectionRatio: ratio }])
    }
    observe = vi.fn()
    disconnect = vi.fn()
  })
  const hide = (hidden: boolean) => {
    tab.hidden = hidden
    tab.dispatchEvent(new Event('visibilitychange'))
  }
  try {
    const stop = watchIdle(node as unknown as Element)!
    show!(1)
    expect(live).toBe(false)
    hide(false)
    expect(live).toBe(true)
    hide(true)
    expect(live).toBe(false)
    show!(0)
    hide(false)
    expect(live).toBe(false)
    show!(0.25)
    expect(live).toBe(true)
    stop()
    show!(1)
    hide(false)
    expect(live).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})
