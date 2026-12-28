import constants from '@duck/contracts/constants.json'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Render without a browser
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { readerReport } from '../../../scripts/count_reader.ts'
import { testTable } from '../../../scripts/test_table.ts'
import { Privacy } from './Privacy.tsx'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))

it('says what we compare and names the shake limit and cutoff', async () => {
  vi.stubGlobal('__TEST_TABLE__', testTable({}))
  for (const key of ['BUILD_ID', 'MARKED_READER_RESULT', 'READER_GUESSES', 'PEEK_SCREEN_RESULT', 'MADE_UP_HABIT_RESULT']) vi.stubGlobal('__' + key + '__', 'test')
  try {
    const { How } = await import('./More.tsx')
    const html = render(<MemoryRouter><How /></MemoryRouter>)
    expect(html).toContain('We compare the paths players draw. We cannot tell what they understood.')
    expect(html).toContain(`up to ${constants.shakes.toLocaleString('en-US')} times`)
    expect(html).toContain(`more than 1 time in ${1 / constants.unsureAbove}`)
    expect(html).toContain(readerReport().range)
    expect(html).toContain('The first report gave away some answers.')
    expect(html.match(/Not tested yet/g)).toHaveLength(4)
  } finally { vi.unstubAllGlobals() }
})

it('says how to erase saved sentences after a visit', () => {
  const html = render(<MemoryRouter><Privacy /></MemoryRouter>)
  expect(html).toContain('stay on this computer')
  expect(html).toContain('Delete all sentences')
})

it('reports a download request without claiming the file was saved', async () => {
  const { downloadNotice } = await import('../reveal/CardView.tsx')
  expect(downloadNotice('card.png')).toBe('Asked your browser to download card.png.')
})
