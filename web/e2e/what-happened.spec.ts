import { expect, test } from '@playwright/test'
import { answerAllFive, enter, fits, watch } from './help.ts'

test('only pressing the recording after reveal downloads it, Escape restores the arrows', async ({ page, context }) => {
  const faults = watch(page)
  const requests: string[] = []
  context.on('request', request => {
    if (/\/clips(?:-[^/]+)?\.json/.test(request.url())) requests.push(request.url())
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const button = page.getByRole('button', { name: 'What happened in this round' })
  await enter(page.getByRole('button', { name: 'Draw what you would do' }))
  await expect(button).toHaveCount(0)
  await answerAllFive(page, Array(5).fill('The corner'), enter)
  await expect(button).toBeVisible()
  await expect(page.locator('[data-line]')).toHaveCount(5)
  expect(requests).toHaveLength(0)
  await enter(button)
  const slider = page.getByRole('slider', { name: 'Round time' })
  await expect(slider).toBeFocused()
  expect(requests).toHaveLength(1)
  await expect(page.getByText('This is what happened. It is not the right answer.')).toBeVisible()
  const map = page.locator('.reveal-map')
  await expect(map).toContainText('Made-up round')
  await expect(map).toContainText(/We saw .*near the spot/)
  await expect(map.locator('[data-dot]')).toHaveCount(5)
  await expect(map.locator('[data-line]')).toHaveCount(5)
  await expect(slider).toHaveValue('0')
  await enter(page.getByRole('button', { name: 'Step 1 s' }))
  await expect(slider).toHaveValue('1')
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('1.5')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
  }
  await slider.press('Escape')
  await expect(button).toBeFocused()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await expect(slider).toHaveCount(0)
  await expect(map.locator('[data-line]')).toHaveCount(5)
  expect(faults).toEqual([])
})

test('a recording with few moments steps through them and never plays', async ({ page }) => {
  const faults = watch(page)
  await page.route(/\/clips(?:-[^/]+)?\.json/, async route => {
    const response = await route.fetch()
    const file = await response.json()
    for (const film of Object.values<{ end: number; players: { track: number[][] }[] }>(file.after)) {
      film.end = 20
      for (const p of film.players) p.track = p.track.filter(([t]) => t === 0 || t === 6)
    }
    await route.fulfill({ response, json: file })
  })
  await page.goto('/')
  await enter(page.getByRole('button', { name: 'Draw what you would do' }))
  await answerAllFive(page, Array(5).fill('The corner'), enter)
  await enter(page.getByRole('button', { name: 'What happened in this round' }))
  const slider = page.getByRole('slider', { name: 'Round time' })
  await expect(slider).toBeFocused()
  await expect(page.getByText('The recording has 2 moments. We do not know where they walked in between.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Play|Pause|Step 1 s)$/ })).toHaveCount(0)
  const map = page.locator('.reveal-map')
  await expect(map).toContainText('Second 0 of 20')
  await expect(map.locator('[data-dot]')).toHaveCount(5)
  await enter(page.getByRole('button', { name: 'Next moment' }))
  await expect(map).toContainText('Second 6 of 20')
  await expect(map.locator('[data-dot]')).toHaveCount(5)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
  }
  await enter(page.getByRole('button', { name: 'Start over' }))
  await expect(map).toContainText('Second 0 of 20')
  await slider.press('ArrowRight')
  await expect(map).toContainText('Second 6 of 20')
  expect(faults).toEqual([])
})

test('says that a dot leaves the map when only one player goes out of sight', async ({ page }) => {
  const line = 'A dot leaves the map when we lose sight of that player.'
  let gap = false
  await page.route(/\/clips(?:-[^/]+)?\.json/, async route => {
    const response = await route.fetch()
    const file = await response.json()
    if (gap) for (const film of Object.values<{ players: { track: number[][] }[] }>(file.after)) {
      film.players[0]!.track = film.players[0]!.track.filter(([t]) => t === 0)
    }
    await route.fulfill({ response, json: file })
  })
  for (gap of [false, true]) {
    await page.goto('/')
    await enter(page.getByRole('button', { name: 'Draw what you would do' }))
    await answerAllFive(page, Array(5).fill('The corner'), enter)
    await enter(page.getByRole('button', { name: 'What happened in this round' }))
    await expect(page.getByRole('slider', { name: 'Round time' })).toBeFocused()
    await expect(page.getByText(line)).toHaveCount(gap ? 1 : 0)
  }
})
