import { expect, test } from '@playwright/test'
import { files, plantStand } from '../src/habits/testing.ts'
import { fits, tab, TAB, whole } from './help.ts'

const pick = '/habits?team=Acorns&map=courtyard&side=attack&ability=recon-bolt'

test('open the saved standing spot from an empty map by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(pick)
  await expect(page.locator('.hb-words')).toContainText('No standing spot repeats often enough.')
  await expect(page.locator('.hb-words')).toContainText(/We tried [1-9]\d* cases on attack/)
  await expect(page.locator('[data-stand]')).toHaveCount(0)
  await tab(page, page.getByRole('button', { name: /Show a standing spot/ }))
  await page.keyboard.press('Enter')
  const card = page.locator('[data-seen]')
  await expect(card.locator('[data-stand]')).toBeVisible()
  await expect(card).toContainText('Lanterns, Sova with Recon bolt')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/habits?team=Lanterns&map=courtyard&side=defence&ability=turret')
    const door = card.locator('.hb-door', { hasText: 'Recon bolt' })
    await tab(page, door)
    await fits(page)
    await page.keyboard.press('Enter')
    await expect(card.locator('[data-stand]')).toBeVisible()
    await expect(card.locator('.hb-words .source-tag')).toHaveText('Counted in made-up rounds')
    await expect(card.locator('.hb-map')).toContainText('Laundry line')   // the card says "near Laundry line"
    await expect(card).toContainText(/22 of 48.*Mar 1 to Mar 4, 2031/)
    await expect(card).not.toContainText('Mar 5')
    await tab(page, card.getByRole('button', { name: 'Open the later match' }))
    await page.keyboard.press('Enter')
    await expect(card.locator('[data-later]')).toBeFocused()
    await expect(card.locator('[data-later]')).toContainText(/5 of 12.*Mar 5, 2031/)
    await fits(page)
  }
})

test('a planted standing spot opens by keyboard without offering a drill', async ({ page }) => {
  const { tried } = files()
  expect(tried.madeUp).toBe(true)
  plantStand(tried)
  await page.route('**/assets/tried-*.json', route => route.fulfill({ json: tried }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.goto(pick.replace('recon-bolt', 'turret'))
    // A narrow page keeps the filters behind one button. Wait for the counts first, or neither is there yet.
    await expect(page.locator('.hb-filters:not([aria-hidden])')).toBeVisible()
    const more = page.getByRole('button', { name: 'More filters' })
    if (await more.isVisible()) await more.press('Enter')
    const ability = page.getByRole('combobox', { name: 'Ability', exact: true })
    await ability.focus()
    await page.keyboard.press('r')
    await page.keyboard.press('e')
    await page.keyboard.press('c')
    await expect(ability).toHaveValue('recon-bolt')
    const card = page.locator('[data-seen]')
    await expect(card.locator('[data-stand]')).toBeVisible()
    await expect(card.locator('[data-ring], .hb-box, a')).toHaveCount(0)
    await expect(card).toContainText('Stands here to use it')
    await expect(card).toContainText('This is where they stand. We do not know where it lands.')
    await expect(card).toContainText(/24 of 48.*Mar 1 to Mar 4, 2031/)
    await expect(card).toContainText(/Other teams.*3 of 48 rounds.*Mar 1 to Mar 4, 2031/)
    await expect(card).not.toContainText(/Mar 5|1 of 12|clear the box|practise/i)
    await whole(page)
    const open = card.getByRole('button', { name: /Open the later match/ })
    // The open filters stand between the menu and this button. Tab past them, as a person would.
    for (let i = 0; i < 20 && !(await open.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press(TAB)
    await expect(open).toBeFocused()
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await page.keyboard.press('Enter')
    await expect(card.locator('[data-later]')).toBeFocused()
    await expect(card.locator('[data-later]')).toContainText(/1 of 12.*Mar 5, 2031/)
    await whole(page)
  }
})
