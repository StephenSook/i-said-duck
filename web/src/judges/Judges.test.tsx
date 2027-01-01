import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's test renderer
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { judgeGuide, withTaskCounts } from '../../../scripts/judges.ts'
import { OwnPage, Page } from '../habits/Page.tsx'
import { shipped } from '../habits/testing.ts'
import { watchTickets } from '../local/liveTicket.ts'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))

const guide = judgeGuide()
const leakCounts = {
  date: 'December 28, 2026',
  first: {
    leaks: { caught: 9, total: 20 },
    views: { caught: 8, total: 10 },
    overall: { caught: 17, total: 30 },
  },
  second: {
    leaks: { caught: 20, total: 20 },
    views: { caught: 10, total: 10 },
    overall: { caught: 30, total: 30 },
  },
} as const
const markedReaderResult = 'Our marked examples did not reach our goal.'
vi.stubGlobal('__BUILD_ID__', null)
vi.stubGlobal('__JUDGE_GUIDE__', guide)
vi.stubGlobal('__LEAK_COUNTS__', leakCounts)
vi.stubGlobal('__MARKED_READER_RESULT__', markedReaderResult)
const { Judges, openLink, leaveLink, featuredTaskHashes } = await import('./Judges.tsx')

it('only leaves the judge visit after the server sends the browser back home', async () => {
  const ask = vi.fn<typeof fetch>()
  ask.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(new Response(null, { status: 503 }))
  ask.mockResolvedValueOnce(new Response('<html>'))
  ask.mockResolvedValueOnce({ type: 'opaqueredirect' } as Response)
  const changed = vi.fn()
  const stop = watchTickets(changed)
  try {
    for (const ok of [false, false, false, true]) {
      expect(await leaveLink(ask)).toBe(ok)
      expect(changed).toHaveBeenCalledTimes(ok ? 1 : 0)
    }
  } finally { stop() }
  expect(ask).toHaveBeenCalledWith('/solo/judge/leave', expect.objectContaining({ redirect: 'manual' }))
})

it('sends the code of the private link in the body, never in an address', async () => {
  const code = 'abcdefghijklmnopqrstu_'
  const ask = vi.fn<typeof fetch>()
  for (const [status, said] of [[204, 'open'], [403, 'closed'], [503, 'lost'], [404, 'lost']] as const) {
    ask.mockResolvedValueOnce(new Response(null, { status }))
    expect(await openLink(code, ask)).toBe(said)
  }
  ask.mockRejectedValueOnce(new TypeError('no network'))
  expect(await openLink(code, ask)).toBe('lost')
  for (const [address, init] of ask.mock.calls) expect([address, init?.method, init?.body]).toEqual(['/solo/judge', 'POST', code])
})

it('puts the habit map first and keeps all judging points, records and limits visible', () => {
  const html = renderToStaticMarkup(<MemoryRouter><Judges /></MemoryRouter>)
  expect([...html.matchAll(/href="(\/(?!#)[^"]*)"/g)].map(match => match[1])).toEqual([
    '/habits', '/?example=reveal', '/peek', '/together', '/judges#built', '/coach', '/table?example', '/story', '/cheat', '/how#marked-reader',
  ])
  expect(html).toMatch(/href="\/#tour"[^>]*>Watch a round</)
  expect(html.replaceAll('&#x27;', "'")).toContain("Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, Category 1")
  expect(html.match(/\/blob\/main\/docs\/agent-tasks\//g)).toHaveLength(guide.tasks.length)
  expect.soft(html.split('</ol>')[0]!.includes(`Air or Junie ran ${guide.tasks.length} of ${guide.total} tasks`)).toBe(true)
  expect.soft(html.match(/Air or Junie/g)).toHaveLength(1)
  expect.soft(guide.missing.join(' ')).toContain('Most work ran outside JetBrains tools')
  const featured = featuredTaskHashes.map(hash => {
    const matches = guide.tasks.filter(task => task.commit.startsWith(hash))
    expect(matches, `Expected one guide task for ${hash}`).toHaveLength(1)
    return matches[0]!
  })
  const other = guide.tasks.filter(task => !featured.includes(task))
  const built = html.split('<section aria-labelledby="built">')[1]!.split('</section>')[0]!
  expect([...built.matchAll(/\/blob\/main\/docs\/agent-tasks\/([^"?]+)/g)].map(([, record]) => record))
    .toEqual([...featured, ...other].map(task => task.record))
  expect(built).toContain(`<details class="card codes"><summary>See the other ${other.length} tasks</summary>`)
  expect(built).not.toContain('<details open')
  expect([...built.matchAll(/<details\b/g)]).toHaveLength(1)
  const list = html.split('Not done yet</h2>')[1]
  expect(list?.match(/<li>/g)).toHaveLength(guide.missing.length)
})

it('shows the marked reader result and links to it on How it works', () => {
  const html = renderToStaticMarkup(<MemoryRouter><Judges /></MemoryRouter>)
  expect(html).toContain(`<b>A goal we missed. </b>${markedReaderResult}`)
  expect(html).toMatch(/href="\/how#marked-reader"[^>]*>See the test<\/a>/)
})

it('the category links open the promised views of the made-up season', async () => {
  const table = readFileSync('JUDGES.md', 'utf8').split('<details>')[1]!
  const data = shipped()
  const links = new Map([...table.matchAll(/\[([^\]]+)\]\((https:\/\/[^)]+\/habits[^)]*)\)/g)].map(([, label, url]) => [label, new URL(url!)]))
  function screen(label: string) {
    const url = links.get(label)!
    const View = url.searchParams.get('view') === 'us' ? OwnPage : Page
    return renderToStaticMarkup(<MemoryRouter initialEntries={[url.pathname + url.search]}><View data={data} /></MemoryRouter>)
  }
  expect(screen('Filter spots')).toContain('data-seen="habit"')
  // The made-up season has one standing spot, and it is for a recon bolt. So for a smoke its page offers that one.
  expect(screen('where a smoke starts')).toContain('Show a standing spot')
  for (const weapon of ['Operator', 'Odin']) expect(screen(weapon)).toContain('held the ' + weapon)
  expect(screen('map')).toContain('Holder positions ')
  for (const [team, weapon] of [['Teapots', 'Operator'], ['Anchors', 'Odin']] as const) {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={[`/habits?team=${team}&map=courtyard&side=defence&ability=${weapon}`]}><Page data={data} /></MemoryRouter>)
    expect(html).toContain(`Did the main ${weapon} holder change?`)
    expect(html).toContain('Holder positions from 0 to 20 seconds.')
  }
  expect(screen('More filters')).toContain('Fewer filters')
  expect(screen('Darker spots')).toContain('Darker is more often.')
  expect(screen('Every round')).toContain('Every round, newest first')
  expect(screen('What attackers used nearby')).toMatch(/Practise this.*What attackers used nearby.*Used by/)
  expect(screen('Us')).toContain('Play as the attackers')
  expect(screen('Map filters')).toContain('aria-label="Filters"')
})

it('shows who ran the made-up leak checks and both dated counts in a small table', () => {
  const html = renderToStaticMarkup(<MemoryRouter><Judges /></MemoryRouter>)
  expect(html).toContain('The same agent chose the leaks and ran them.')
  expect(html).toContain('first 30 planted privacy faults')
  const command = html.match(/<code>pnpm leaks:plant<\/code> runs all \d+ planted faults/)?.[0]
  expect(command).toBeDefined()
  expect(readFileSync('AI_SHOWCASE.md', 'utf8')).toContain(command!.replace(/<\/?code>/g, '`'))
  expect(html).toContain('We fixed the checks, not the product.')
  expect(html.match(/December 28, 2026/g)).toHaveLength(2)
  for (const count of ['9 of 20', '8 of 10', '17 of 30', '20 of 20', '10 of 10', '30 of 30']) {
    expect(html).toContain(count)
  }
  expect(html).toContain('class="how-tests"')
})

it('uses the build for records and code, falling back to main', () => {
  for (const id of ['abcdef123456', 'dirty', null]) {
    vi.stubGlobal('__BUILD_ID__', id)
    const html = renderToStaticMarkup(<MemoryRouter><Judges /></MemoryRouter>)
    const ref = id && id !== 'dirty' ? id : 'main'
    expect(html.split('/blob/' + ref + '/docs/agent-tasks/')).toHaveLength(guide.tasks.length + 1)
    expect(html).toContain('/tree/' + ref + '"')
  }
})

it('updates the guide count when another task is logged', async () => {
  const log = readFileSync('docs/JETBRAINS-LOG.md', 'utf8')
  const row = log.split('\n').find(line => /^\| \d{4}-/.test(line) && /\| (Air|Junie)\b/.test(line))!
  const next = judgeGuide(log + '\n' + row)
  expect(next.total).toBe(guide.total + 1)
  expect(next.tasks).toHaveLength(guide.tasks.length + 1)
  expect(next.missing).toEqual(guide.missing)
  const guideText = readFileSync('JUDGES.md', 'utf8')
  expect(withTaskCounts(guideText, guide.tasks.length)).toBe(guideText)
  expect(withTaskCounts(guideText, next.tasks.length)).toContain(next.tasks.length + ' tasks in [Air or Junie]')
  expect(() => withTaskCounts(guideText.replace(/tasks in/, 'jobs in'), 1)).toThrow('go stale')
})

it('gives the privacy check with the same command as JUDGES.md', async () => {
  const html = renderToStaticMarkup(<MemoryRouter><Judges /></MemoryRouter>)
  const lines = [...html.matchAll(/<code class="block">([^<]+)<\/code>/g)].map(match => match[1]!)
  expect(readFileSync('JUDGES.md', 'utf8')).toContain(lines.map(line => '    ' + line).join('\n'))
  const test = html.match(/\/blob\/main\/(server\/[^"]+)"/)![1]!
  expect(lines[1]).toContain(test.replace('server/', ''))
  expect(readFileSync(test, 'utf8')).toContain('catches a planted leak first')
})

it('uses a native link to the heading', () => {
  const html = renderToStaticMarkup(<MemoryRouter><Judges /></MemoryRouter>)
  expect(html.includes('<a class="button" href="/judges#built">See the tasks</a>')).toBe(true)
})
