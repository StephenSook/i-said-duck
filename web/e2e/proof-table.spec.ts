import { expect, test } from '@playwright/test'
import { countHeld } from '../src/habits/held.ts'
import { soloFiles } from '../src/habits/testing.ts'
import type { Documents } from '../src/source/fields.ts'
import { names } from '../src/source/read.ts'
import { fits } from './help.ts'

test.use({ reducedMotion: 'reduce' })

test('an uploaded season fills the proof table and the video count', async ({ page }) => {
  const docs: Documents = soloFiles(true)
  const counts = countHeld([...docs.habits.habits, ...docs.season.habits])
  docs.season.tests = { madeUp: true, habits: { ...counts, countedBy: 'Sample count' } }
  const files = new Map(Object.entries(names).map(([key, name]) => ['/solo/v1/' + name + '.json', docs[key as keyof Documents]]))
  const habit = docs.habits.habits[0]!
  await page.route(url => url.pathname.startsWith('/solo/'), route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/solo/now') return route.fulfill({ json: { address: '/solo/v1/' } })
    return files.has(path) ? route.fulfill({ json: files.get(path), headers: { 'X-Season-Version': 'v1' } }) : route.abort()
  })

  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/how')
    const table = page.getByRole('table', { name: 'What we tested' })
    await expect(table).toContainText(`${counts.held} of ${counts.total} made-up habits held. ${counts.faded} faded. ${counts.unclear} unclear. Counted by Sample count.`)
    await expect(table).toContainText('Rounds in one match are linked')
    await fits(page)
    for (const watched of [0, 1]) {
      habit.byEye = { watched, confirmed: watched }
      await page.goto('/habits?habit=' + habit.id + '&later=1')
      const more = page.getByText('How sure is this', { exact: true })
      await more.press('Enter')
      expect(await more.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(48)
      await expect(page.getByText(watched ? '1 of 70 rounds watched by eye. 1 agreed' : 'No video was checked.')).toBeVisible()
      await fits(page)
    }
  }
})
