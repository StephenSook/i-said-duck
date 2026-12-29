import { expect, test } from '@playwright/test'
import { enter, fits } from './help.ts'
import { files } from '../src/habits/testing.ts'

test('check a sheet in order without sending it or guessing from the filters', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits')
  await enter(page.locator('#hb-old'))
  const form = page.getByRole('form', { name: 'Check an old note' })
  const input = form.getByRole('textbox')
  const sent: string[] = []
  page.on('request', r => sent.push(r.url(), r.postData() ?? ''))
  const lines = ['Teapots courtyard defence turret', 'quackword', 'Lanterns courtyard defence trapwire',
    'Kettles rooftops defence alarmbot', 'Geese or Swans Pondside defence Alarm box', 'Acorns courtyard defence trapwire']
  await input.fill(lines.join('\n'))
  const submit = form.getByRole('button', { name: 'Check these notes' })
  await enter(submit)
  const rows = form.locator('[data-note]')
  await expect(rows.locator('b')).toHaveText(['Still true.', 'Could not match this line.', 'Mostly gone.',
    'Not clear.', 'Could not match this line.', 'No count.'])
  await expect(rows.nth(2)).toContainText('Your notes on Lanterns are out of date.')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
  await input.fill(Array(41).fill(lines[0]).join('\n'))
  await expect(rows).toHaveCount(0)
  await enter(submit)
  await expect(rows).toHaveCount(40)
  await expect(form).toContainText('Only the first 40')
  await input.fill('quackword')
  await enter(form.getByRole('button', { name: 'Check this note' }))
  await expect(rows).toHaveText('Could not match this line.')
  expect(sent.join(' ')).not.toContain('quackword')
  expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage, document.cookie]))).not.toContain('quackword')
})

test('change one filter, then compare the dated counts and switch the map', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { tried } = files()
  expect(tried.madeUp).toBe(true)
  Object.assign(tried.depth!.newSpots![0]!, { team: 'Lanterns', ability: 'trapwire' })
  await page.route('**/assets/tried-*.json', route => route.fulfill({ json: tried }))
  await page.goto('/habits?team=Lanterns&map=courtyard&side=attack&ability=trapwire')
  await enter(page.getByRole('button', { name: 'Switch to Defence' }))
  await expect(page.locator('[data-seen=habit]')).toBeFocused()
  await expect(page.locator('.hb-who')).toContainText('Lanterns')
  await enter(page.locator('.hb-words').getByRole('button', { name: /Open the later/ }))
  const line = page.locator('.hb-side line[stroke-dasharray]')
  await expect(line).toHaveCount(0)
  await enter(page.locator('.hb-swap').getByRole('button', { name: /^Later/ }))
  await expect(line).toHaveCount(1)
  const rates = page.locator('.hb-rates')
  await expect(rates).toBeHidden()
  await enter(page.locator('details:has(> .hb-rates) > summary'))
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
    const bars = await rates.locator('[aria-hidden=true]').evaluateAll(nodes => nodes.map(n =>
      100 * n.firstElementChild!.getBoundingClientRect().width / n.getBoundingClientRect().width))
    expect(bars[0]).toBeCloseTo(100 * 29 / 48, 1)
    expect(bars[1]).toBeCloseTo(100 * 18 / 240, 1)
  }
  await enter(page.locator('.hb-swap').getByRole('button', { name: /^First/ }))
  await expect(line).toHaveCount(0)
  await page.goto('/habits?view=us&own=The+Swans')
  await enter(page.locator('summary').filter({ hasText: 'If not here' }))
  await expect(page.getByText(/Near Top stairs, 5 of 20/)).toBeVisible()
})
