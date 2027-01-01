import { expect, test } from '@playwright/test'
import { soloFiles } from '../src/habits/testing.ts'
import { seasonOf } from '../src/source/season.ts'
import { enter, fits } from './help.ts'

test('the first page opens what our own team does, when the season names it', async ({ page }) => {
  const season = seasonOf(soloFiles(false))
  const own = season.data.ownTeam!
  expect(own).toBeTruthy()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'New here? See the story' })).toBeVisible()
  await expect(page.getByRole('link', { name: `What ${own} does` })).toHaveCount(0)
  await page.addInitScript(season => { window.duckSeason = { address: '/solo/paper/', season } }, season)
  await page.goto('/')
  const link = page.getByRole('link', { name: `What ${own} does` })
  await expect(link).toBeVisible()
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48)
  await fits(page)
  await enter(link)
  await expect(page).toHaveURL(/\/habits\?view=us/)
  await expect(page.getByRole('combobox', { name: 'Our team' })).toHaveValue(own)
})
