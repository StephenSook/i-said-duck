import { expect, test } from '@playwright/test'
import { enter } from './help.ts'

test('open the round rules and reveal the two groups by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?habit=geese-pondside-alarm')
  const main = page.locator('main')
  const answers = page.getByRole('region', { name: 'What attackers used nearby' })
  await expect(main.locator('[data-early]')).toContainText('Last seen Apr 10, 2030')
  await expect(main).not.toContainText(/12 of 20/)
  const rules = main.locator('.hb-words summary').filter({ hasText: 'rounds with' })
  await expect(rules).toContainText('with Fixer')
  await rules.press('Enter')
  await expect(main.locator('.hb-words details').filter({ hasText: 'rounds with' })).toContainText('0 without Fixer')
  await enter(main.locator('.hb-words').getByRole('button', { name: /Open the later/ }))
  await expect(main.locator('[data-later]')).toBeFocused()
  await enter(page.locator('#hb-answers'))
  await expect(answers).toContainText(/The Geese.*30 of 50.*Jan 10 to Apr 10, 2030/)
  await expect(answers).toContainText(/Jan 10 to Jun 10, 2030.*All attacking teams.*14 of 42.*3 teams/)
  await expect(answers).toContainText('One round can be in more than one row')
  await enter(main.getByRole('button', { name: 'Show as a table' }))
  await expect(main.getByRole('heading', { name: /newest first/ })).toBeVisible()
  await expect(main.locator('tbody tr').first()).toContainText('Jun 10, 2030')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    expect((await rules.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    expect(await main.evaluate(el => [...el.querySelectorAll('*')].filter(n =>
      !n.closest('.hb-table') && n.getBoundingClientRect().right > innerWidth + 1).map(n => n.tagName))).toEqual([])
  }
})

test('the late cutoff and a stopped habit stay readable on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/habits?habit=mugs-rooftops-defence-spycam')
  const rules = page.locator('.hb-words details').filter({ hasText: 'rounds with' })
  await rules.locator('summary').click()
  await expect(rules).toContainText('4 ended too soon')
  await expect(rules).not.toContainText('1 ended too soon')
  await page.goto('/habits?view=us&own=Lanterns')
  const own = page.locator('.hb-own')
  await expect(own.getByRole('heading')).toContainText('Strongest early habit')
  await expect(own).toContainText('Last seen Mar 4, 2031')
  await expect(own).toContainText('Not seen in later matches')
  expect(await own.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})
