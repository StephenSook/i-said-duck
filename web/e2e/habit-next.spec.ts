import { expect, test } from '@playwright/test'
import { enter, fits } from './help.ts'

test('closed questions fit in the previous page height', async ({ page }) => {
  for (const [width, height] of [[390, 844], [1366, 768]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/habits')
    await expect(page.locator('.hb-who')).toBeVisible()
    // These parts can come a moment later on a busy computer.
    for (const part of ['.hb-words details', '.hb-facts details', '#hb-examples', '#hb-common']) await expect(page.locator(part).first()).toBeAttached()
    await page.evaluate(() => document.fonts.ready)
    const sizes = await page.evaluate(() => {
      const measure = () => [document.documentElement.scrollHeight, document.querySelector('.hb-map')!.getBoundingClientRect().bottom]
      const current = measure()
      // Restore only the old visible rows so both layouts use the same fonts and screen.
      const rules = document.querySelector('.hb-words details')!
      rules.parentElement!.replaceWith(rules)
      const pooled = document.querySelector('.hb-facts details')!
      const line = document.createElement('p')
      line.append(...pooled.querySelector('summary')!.childNodes)
      pooled.replaceWith(line)
      const examples = document.querySelector('#hb-examples')!.parentElement!
      examples.classList.replace('gap-2', 'gap-3')
      const watch = examples.querySelector('details')!
      watch.replaceWith(watch.querySelector('p:last-child')!)
      document.querySelector('#hb-common')!.parentElement!.classList.replace('mt-4', 'mt-12')
      return { current, previous: measure() }
    })
    sizes.current.forEach((n, i) => expect(n, JSON.stringify(sizes)).toBeLessThanOrEqual(sizes.previous[i]!))
  }
})

test('guess with a key, see the count and lose the guess on reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?habit=swans-pondside-alarm')
  const fold = (name: string) => page.locator('summary').filter({ hasText: name })
  const guess = page.getByRole('button', { name: 'Still there', exact: true })
  await expect(guess).toBeHidden()
  await enter(fold('Guess'))
  await enter(guess)
  await expect(page.locator('[data-later]')).toBeFocused()
  await expect(page.locator('[data-later]')).toContainText('Your guess: Still there')
  await expect(page.locator('[data-later]')).toContainText('1 of 20')
  await enter(fold('Other teams'))
  await expect(page.locator('.hb-facts')).toContainText('It is higher than in')
  await enter(fold('How sure'))
  await enter(fold('If not here'))
  await enter(fold('Watch these rounds first'))
  await enter(fold('All habits'))
  await enter(fold('What changed'))
  await expect(page.locator('[data-outcome]')).toHaveCount(3)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
  await page.reload()
  await expect(page.locator('[data-later]')).toBeVisible()
  await expect(page.locator('[data-later]')).not.toContainText('Your guess')
})

test('paste season words and correct each pick without sending the note', async ({ page }) => {
  await page.goto('/habits')
  await enter(page.locator('#hb-old'))
  const form = page.getByRole('form', { name: 'Check an old note' })
  const sent: string[] = []
  page.on('request', r => sent.push(r.url(), r.postData() ?? ''))
  await form.getByRole('textbox').fill('Lanterns, COURTYARD attack Trapwire at Bakery door quackword')
  await expect(form).toContainText('quackword')
  const values = () => form.locator('select').evaluateAll(els => els.map(el => (el as HTMLSelectElement).value))
  expect(await values()).toEqual(['Lanterns', 'courtyard', 'attack', 'trapwire', 'Bakery door'])
  for (const [i, value] of ['Mugs', 'rooftops', 'defence', 'spycam', 'Water tank'].entries())
    await form.locator('select').nth(i).selectOption(value)
  expect(await values()).toEqual(['Mugs', 'rooftops', 'defence', 'spycam', 'Water tank'])
  await enter(form.getByRole('button', { name: 'Check this note' }))
  expect(sent.join(' ')).not.toContain('quackword')
  expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage, document.cookie]))).not.toContain('quackword')
  await fits(page)
})
