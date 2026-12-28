import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- React's test renderer
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { judgeGuide } from '../../../scripts/judges.ts'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))

const guide = judgeGuide()
vi.stubGlobal('__JUDGE_GUIDE__', guide)
const { Judges } = await import('./Judges.tsx')

it('renders five destinations, all records and the unfinished list without opening a control', () => {
  const html = renderToStaticMarkup(<MemoryRouter><Judges /></MemoryRouter>)
  expect([...html.matchAll(/href="(\/(?!#)[^"]*)"/g)].map(match => match[1])).toEqual(['/', '/coach', '/table', '/story'])
  expect(html.match(/\/blob\/main\/docs\/agent-tasks\//g)).toHaveLength(guide.tasks.length)
  expect(html).toContain(`${guide.tasks.length} of ${guide.total} tasks`)
  expect(html).not.toContain('<details')
  const list = html.split('Not done yet</h2>')[1]
  expect(list?.match(/<li>/g)).toHaveLength(guide.missing.length)
})
