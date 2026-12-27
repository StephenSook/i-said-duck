import { expect, test } from '@playwright/test'

test('first click opens practice and five personal answers stay separate from the example', async ({ page }) => {
  await page.goto('/look/a')
  const draw = page.getByRole('button', { name: 'Draw what you would do' })
  await expect(draw).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(draw).toBeInViewport({ ratio: 1 })
  await draw.click()
  await expect(page.getByText('All five are you')).toBeVisible()
  for (let seat = 1; seat <= 5; seat++) {
    await expect(page.getByRole('heading', { name: 'Seat ' + seat + ' of 5' })).toBeVisible()
    await page.getByLabel('No drawing? Choose a place').selectOption('Long gate')
    await page.getByRole('button', { name: 'Lock my arrow' }).click()
  }
  await page.getByRole('button', { name: 'Show all five' }).click()
  await expect(page.getByText(/All five are you/)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.getByText(/not real people/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Change the words' }).click()
  await page.getByRole('textbox').fill('Clear the box now.')
  await draw.click()
  await expect(page.getByText('"Clear the box now."')).toBeVisible()
})

test('reduced motion shows the complete example and the retry takes new words', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/look/a?step=reveal')
  await expect(page.getByText('Made-up example, not real people')).toBeVisible()
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
  await expect(page.locator('[data-arrow] text')).toHaveCount(5)
  await expect(page.locator('[data-spot=open]')).toBeVisible()
  await expect(page.getByRole('heading')).toHaveText('5 people, 3 plans.')
  await expect(page.getByRole('row')).toHaveCount(3)
  await expect(page.locator('.team .person')).toHaveCount(5)
  await expect(page.locator('[data-part=duck]')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Change the words' })).toHaveCSS('opacity', '1')
  await page.getByRole('button', { name: 'Change the words' }).click()
  await expect(page.getByRole('textbox')).toHaveValue('Somebody clear the alarm box before we go in.')
})

test('pause holds the wire and the menu opens the contact sheet', async ({ page }) => {
  await page.goto('/look/a')
  const wire = page.locator('[data-ends]')
  await expect(wire).toHaveAttribute('transform', /matrix/)
  await page.getByRole('button', { name: 'Pause motion' }).click()
  const transform = await wire.getAttribute('transform')
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await expect(wire).toHaveAttribute('transform', transform!)
  await page.getByRole('button', { name: 'Resume motion' }).click()
  await expect(wire).not.toHaveAttribute('transform', transform!)
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByText('Meet the six').click()
  await expect(page.locator('.person')).toHaveCount(18)
  for (const part of ['head', 'arm-left', 'arm-right'])
    await expect(page.locator('[data-part=' + part + ']')).toHaveCount(18)
})

test('a click skips the reveal', async ({ page }) => {
  await page.goto('/look/a?step=reveal')
  await page.locator('.answer small').click()
  await expect(page.locator('.answer button')).toHaveCSS('opacity', '1', { timeout: 500 })
  await expect(page.locator('[data-arrow]')).toHaveCount(5)
})

test('the five paths grow together before the spot and next step', async ({ page }) => {
  await page.addInitScript(() => {
    const counts: number[] = []
    const changes = new MutationObserver(() => {
      const box = document.querySelector('.answer')
      if (!box) return
      const count = box.querySelectorAll('[data-arrow]').length
      if (count !== counts.at(-1)) counts.push(count)
      if (box.querySelector('[data-spot]') && box.querySelectorAll('[data-arrow] text').length !== 5) counts.push(-1)
      document.documentElement.dataset.sequence = counts.join(',')
    })
    changes.observe(document, { childList: true, subtree: true })
  })
  await page.goto('/look/a?step=reveal')
  await expect(page.locator('.answer button')).toHaveCSS('opacity', '1')
  await expect(page.locator('html')).toHaveAttribute('data-sequence', '0,5')
  await expect(page.locator('[data-spot=open]')).toBeVisible()
})
