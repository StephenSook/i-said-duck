import { expect, test } from '@playwright/test'
import { enter, finish, fits, tab, watch } from './help.ts'

test.use({ reducedMotion: 'reduce' })

test('copy, read and try a solo result by keyboard without changing an open practice', async ({ page }, info) => {
  if (info.project.name === 'small-phone') await page.setViewportSize({ width: 320, height: 640 })
  const faults = watch(page)
  const api: string[] = []
  page.on('request', r => { if (/^\/(api|solo)\//.test(new URL(r.url()).pathname)) api.push(r.url()) })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const words = 'Wait near <b>the gate</b>.'
  await page.goto('/')
  await enter(button('Use my words'))
  await page.getByLabel('Your sentence').fill(words)
  await enter(button('Draw what you would do'))
  for (const pass of [1, 2]) {
    if (pass === 2) {
      await enter(button('Change the words'))
      await page.locator('textarea').fill('Now take the stairs.')
      await enter(button('Try it on a similar round'))
    }
    await page.getByLabel(/No drawing/).selectOption({ index: 1 })
    await enter(button('Lock my arrow'))
    await enter(button('Show it with 1 of 5'))
  }
  await enter(button('Finish with these words'))
  await finish(page, control => enter(control, 'Space'))
  const copy = button('Copy a link to this round')
  await expect(copy).toBeEnabled()
  await fits(page)
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => { document.body.dataset.link = text } },
  }))
  await tab(page, copy)
  await page.keyboard.press('Enter')
  await expect(page.locator('body')).toHaveAttribute('data-link', /\/saved\?round#1\.[\w-]+$/)
  const link = (await page.locator('body').getAttribute('data-link'))!
  expect(link.length).toBeLessThanOrEqual(8000)
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error('clipboard unavailable') }
  })
  await enter(copy)
  const copyStatus = page.getByRole('status').filter({ hasText: 'This browser could not copy the link.' })
  await expect(copyStatus).toContainText('This browser could not copy the link.')
  const manualLink = page.getByRole('textbox', { name: 'Round link' })
  await expect(manualLink).toBeVisible()
  await expect(manualLink).toHaveValue(link)
  await expect(manualLink).toHaveAttribute('readonly', '')
  await expect(copyStatus).toContainText('Copy it from the field below.')
  await tab(page, manualLink)
  await expect.poll(() => manualLink.evaluate(e => {
    const field = e as HTMLTextAreaElement
    return field.selectionStart === 0 && field.selectionEnd === field.value.length
  })).toBe(true)
  await fits(page)
  const line = await page.locator('.result-card .typed').first().innerText()
  await page.goto('/')
  await enter(button('Use my words'))
  const draft = page.getByLabel('Your sentence')
  await draft.fill('Keep my own words.')
  const saved = () => page.evaluate(() => Object.entries(sessionStorage).filter(([k]) => /^duck-(step|words|draft|line|sentences)/.test(k)).sort())
  const before = await saved()
  expect(JSON.stringify(before)).toContain('Keep my own words.')
  await page.goto(link)
  const main = page.locator('main')
  await expect(main).toContainText('Your practice is still here.')
  await expect(main).toContainText(words)
  await expect(main).toContainText('Now take the stairs.')
  await expect(main).toContainText(line)
  await expect(main.locator('[data-arrow]')).toHaveCount(2)
  await expect(main).toContainText('Seat 2: no answer.')
  await expect(main.locator('button, input, textarea, select, a')).toHaveCount(1)
  await fits(page)
  await page.setViewportSize({ width: 768, height: 1024 })
  await fits(page)
  expect(await saved()).toEqual(before)
  const again = page.getByRole('link', { name: 'Try it yourself' })
  await tab(page, again)
  const popup = page.waitForEvent('popup')
  await page.keyboard.press('Enter')
  const trial = await popup
  await expect(trial.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
  await expect(trial.locator('main')).toContainText(words)
  await trial.close()
  await page.goBack()
  await expect(draft).toHaveValue('Keep my own words.')
  // Each page that opens asks once which season to use. Nothing else leaves the phone.
  expect(api.filter(url => new URL(url).pathname !== '/solo/now')).toEqual([])
  expect(api.length).toBeGreaterThan(0)
  expect(faults).toEqual([])
})

test('an unreadable round shows only a sentence and Start', async ({ page }) => {
  for (const hash of ['', '#1.bad', '#2.x', '#unknown', '#1.' + 'a'.repeat(8000)]) {
    await page.goto('/saved?round' + hash)
    await expect(page.locator('main')).toHaveText(/This round link does not work\.\s*Start$/)
    await fits(page)
  }
  await enter(page.getByRole('link', { name: 'Start', exact: true }))
  await expect(page.getByRole('button', { name: 'Draw what you would do' })).toBeVisible()
})
