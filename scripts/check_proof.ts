// Run after pnpm build. Serve only built files and the made-up season.
import { chromium, expect } from '@playwright/test'
import { countHeld } from '../web/src/habits/held.ts'
import { soloFiles } from '../web/src/habits/testing.ts'
import type { Documents } from '../web/src/source/fields.ts'
import { names } from '../web/src/source/read.ts'

const docs: Documents = soloFiles(true)
const counts = countHeld([...docs.habits.habits, ...docs.season.habits])
docs.season.tests = { madeUp: true, habits: { ...counts, countedBy: 'Sample count' } }
const files = new Map(Object.entries(names).map(([key, name]) => ['/solo/v1/' + name + '.json', docs[key as keyof Documents]]))
const habit = docs.habits.habits[0]!
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', baseURL: 'http://localhost' })
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/solo/now') return route.fulfill({ json: { address: '/solo/v1/' } })
    if (files.has(path)) return route.fulfill({ json: files.get(path), headers: { 'X-Season-Version': 'v1' } })
    if (path === '/how' || path === '/habits') return route.fulfill({ path: 'web/dist/index.html' })
    if (/^\/(assets|fonts)\/[\w.-]+$/.test(path)) return route.fulfill({ path: 'web/dist' + path })
    return route.abort()
  })

  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/how')
    const table = page.getByRole('table', { name: 'What we tested' })
    await expect(table).toContainText(`${counts.held} of ${counts.total} made-up habits held. ${counts.faded} faded. ${counts.unclear} unclear. Counted by Sample count.`)
    await expect(table).toContainText('Rounds in one match are linked')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    for (const watched of [0, 1]) {
      habit.byEye = { watched, confirmed: watched }
      await page.goto('/habits?habit=' + habit.id + '&later=1')
      const toggle = page.getByText('How sure is this', { exact: true })
      await toggle.press('Enter')
      expect(await toggle.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(48)
      await expect(page.getByText(watched ? '1 of 70 rounds watched by eye. 1 agreed' : 'No video was checked.')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  }
} finally {
  await browser.close()
}
