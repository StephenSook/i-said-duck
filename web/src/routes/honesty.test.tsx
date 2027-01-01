import constants from '@duck/contracts/constants.json'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup as render } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Render without a browser
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { readerReport } from '../../../scripts/count_reader.ts'
import { testTable } from '../../../scripts/test_table.ts'
import { Privacy } from './Privacy.tsx'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }))

it('says what we compare and names the shake limit and cutoff', async () => {
  vi.stubGlobal('__TEST_TABLE__', testTable({}))
  const report = readerReport()
  vi.stubGlobal('__MARKED_READER_RESULT__', report.text)
  for (const key of ['BUILD_ID', 'READER_GUESSES', 'PEEK_SCREEN_RESULT', 'MADE_UP_HABIT_RESULT']) vi.stubGlobal('__' + key + '__', 'test')
  try {
    const { How } = await import('./More.tsx')
    const html = render(<MemoryRouter><How /></MemoryRouter>)
    expect(html).toContain('We compare the paths players draw. We cannot tell what they understood.')
    expect(html).toContain(`up to ${constants.shakes.toLocaleString('en-US')} times`)
    expect(html).toContain(`more than 1 time in ${1 / constants.unsureAbove}`)
    expect(html).toContain(report.range)
    expect(html.match(/<summary[^>]*>([^<]*)<\/summary>/)?.[1]).toContain('24 of 30, Dec 26, 2026. We missed our goal of 26.')
    expect(html).toContain('The first report gave away some answers.')
    const dropped = html.match(/<details[^>]*><summary[^>]*>What we tried and dropped<\/summary>(.*?)<\/details>/)?.[1]
    expect(dropped?.match(/<li>/g)).toHaveLength(2)
    expect(dropped).toMatch(/beat both guesses for defence.*later.*early rounds.*other teams/i)
    for (const text of [dropped, readFileSync('docs/METHOD.md', 'utf8')]) {
      expect.soft(text).toMatch(/private matches[^.]*\. [^.]*cannot rerun/i)
    }
    expect(html.match(/Not tested yet/g)).toHaveLength(4)
  } finally { vi.unstubAllGlobals() }
})

it('says how to erase saved sentences after a visit', () => {
  const html = render(<MemoryRouter><Privacy /></MemoryRouter>)
  expect(html).toContain('stay on this computer')
  expect(html).toContain('Delete all sentences')
})

it('explains public voices only when shipped and still fits the privacy page', async () => {
  const { voices } = await import('../local/voices.ts')
  const original = voices.splice(0)
  const text = () => render(<MemoryRouter><Privacy /></MemoryRouter>).replace(/<[^>]+>/g, ' ').trim()
  try {
    expect(text()).not.toContain('written consent')
    voices.push({ madeUp: true, group: 'Group 1', index: 0, round: 1, wording: 'Test tone.',
      file: 'a'.repeat(64) + '.mp3', consent: '2030-01-04', recordedOn: '2030-01-03' })
    expect(text()).toContain('written consent')
    expect(text().split(/\s+/).length).toBeLessThanOrEqual(310)
  } finally { voices.splice(0, voices.length, ...original) }
})

it('distinguishes practice, live saves and room keys on each device', () => {
  const html = render(<MemoryRouter><Privacy /></MemoryRouter>).replace(/<[^>]+>/g, ' ')
  expect(html).not.toContain('drafts and room seat keys on that phone with no time limit')
  expect(html).not.toContain('unfinished coach room')
  expect(html).toContain('Drafts, arrows and rounds stay until you close this tab.')
  expect(html).toContain('Links, seat numbers and keys saved to rejoin live rooms expire within 24 hours.')
  expect(html).not.toContain('clears that coach key')
  expect(html).toContain('A site copy stays for offline practice')
  expect(html).toContain('practice round and drafts until you start again')
  expect(html).toContain('Live drafts, waiting answers and your last instructions expire 24 hours after saving')
  expect(html).toContain('Android keeps links and seat keys for up to four live rooms')
  expect(html).toContain('24 hours after their last save')
  expect(html).toContain('On iPhone and iPad, seat keys have no time limit')
  expect(html).toContain('Forget rooms')
  // The server keeps a guess until the reveal, so no page may say that it is never saved.
  expect(html).toContain('Teammate guesses go when arrows open.')
  expect(html.trim().split(/\s+/).length).toBeLessThanOrEqual(310)
  expect(html).toContain('camera')
  expect(html).toContain('Bluetooth')
  expect(html).toContain('room file')
  expect(html).toContain('The room file and its key stay until you leave.')
  expect(html).toMatch(/finished.*unsaved.*coach key.*up to 24 hours from opening/i)
  expect(html).toContain('24 hours after an unanswered save')
  // What other people can see, and what a backup can hold. The apps do all four of these.
  expect(html).toContain('Anyone can read your widget')
  expect(html).toContain('Android updates it only for solo and nearby cards')
  expect(html).toContain('They never show your words or arrows')
  expect(html).toContain('Anyone can use player links Android writes to NFC tags')
  expect(html).toContain('iPhone and iPad backups may include practice and live drafts')
})

it('reports a download request without claiming the file was saved', async () => {
  const { downloadNotice } = await import('../reveal/CardView.tsx')
  expect(downloadNotice('card.png')).toBe('Asked your browser to download card.png.')
})
