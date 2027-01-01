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
  await expect(page.locator('[data-later]')).toContainText('Your first guess (Still there) counted.')
  await expect(page.locator('[data-later]')).toContainText('1 of 20')
  await enter(fold('Other teams'))
  await expect(page.locator('.hb-facts')).toContainText('It is higher than in')
  await enter(fold('How sure'))
  await enter(fold('If not here'))
  await expect(page.getByText('Used anywhere on this map: 15 of 20 rounds, May 10 to Jun 10, 2030.')).toBeVisible()
  await enter(fold('Watch these 4 rounds first, out of 70'))
  await enter(fold('All habits'))
  await enter(fold('What changed'))
  await expect(page.locator('[data-outcome]')).toHaveCount(3)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
  await page.reload()
  await expect(page.locator('[data-later]')).toBeVisible()
  await expect(page.locator('[data-later]')).not.toContainText(/guess/i)
})

test('a clear guess scores once, stays on this page and resets on reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/habits?habit=lanterns-courtyard-defence-trapwire')
  const card = page.getByRole('region', { name: 'The habit', exact: true })
  await expect(page.locator('main')).not.toContainText('You called')
  await enter(page.locator('summary').filter({ hasText: 'Guess' }))
  await enter(page.getByRole('button', { name: 'Gone', exact: true }))
  const answer = await page.locator('[data-state]').getAttribute('data-state')
  expect(['alive', 'dead']).toContain(answer)
  await expect(page.locator('[data-later]')).toContainText('Your first guess (Gone) counted.')
  const score = `You called ${answer === 'dead' ? 1 : 0} of 1 right.`
  await expect(page.locator('[data-state]')).toContainText(score)
  const withScore = (await card.boundingBox())!.height
  const scoreLine = page.locator('[data-state] [role="status"]')
  await scoreLine.evaluate(el => el.setAttribute('hidden', ''))
  const withoutScore = (await card.boundingBox())!.height
  await scoreLine.evaluate(el => el.removeAttribute('hidden'))
  expect(withScore - withoutScore).toBeLessThanOrEqual(25)

  await page.goBack()
  await expect(page.locator('[data-later]')).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('You called')
  const otherGuess = page.getByRole('button', { name: 'Still there', exact: true })
  if (!await otherGuess.isVisible()) await enter(page.locator('summary').filter({ hasText: 'Guess' }))
  await enter(otherGuess)
  await expect(page.locator('[data-later]')).toContainText('Your first guess (Gone) counted.')
  await expect(page.locator('[data-later]')).not.toContainText('Still there')
  await expect(page.locator('[data-state]')).toContainText(score)

  // A look at our own habits keeps the score, and the same habit still counts once.
  await enter(page.getByRole('button', { name: 'Us', exact: true }))
  await expect(page.locator('h1')).toContainText('habits')
  await page.goBack()
  await expect(page.locator('[data-later]')).toContainText('Your first guess (Gone) counted.')
  await expect(page.locator('[data-state]')).toContainText(score)
  await enter(page.getByRole('button', { name: 'Us', exact: true }))
  await enter(page.getByRole('button', { name: 'Them', exact: true }))
  await expect(page.locator('main')).not.toContainText('You called')
  if (!await otherGuess.isVisible()) await enter(page.locator('summary').filter({ hasText: 'Guess' }))
  await enter(otherGuess)
  await expect(page.locator('[data-state]')).toContainText(/You called \d of [12] right\./)
  const habit = new URL(page.url()).searchParams.get('habit')
  if (habit === 'lanterns-courtyard-defence-trapwire') await expect(page.locator('[data-state]')).toContainText(score)
  else await expect(page.locator('[data-state]')).toContainText('of 2 right.')

  await page.reload()
  await expect(page.locator('main')).not.toContainText('You called')
  await expect(page.locator('[data-later]')).not.toContainText(/guess/i)
})

test('a guess after the opponent sheet or an opened answer shows no score', async ({ page }) => {
  await page.goto('/habits?habit=swans-pondside-alarm')
  const guess = async () => {
    const gone = page.getByRole('button', { name: 'Gone', exact: true })
    if (!await gone.isVisible()) await enter(page.locator('summary').filter({ hasText: 'Guess' }))
    await enter(gone)
    await expect(page.locator('[data-later]')).toContainText('Your guess: Gone')
    await expect(page.locator('main')).not.toContainText('You called')
  }
  await enter(page.getByRole('button', { name: 'Opponent sheet', exact: true }))
  await enter(page.getByRole('button', { name: 'Back to map', exact: true }))
  await guess()

  await page.goto('/habits?habit=lanterns-courtyard-defence-trapwire')
  await enter(page.locator('.hb-words').getByRole('button', { name: /Open the later/ }))
  await page.goBack()
  await guess()
})

test('no guess and an unclear answer do not show a score', async ({ page }) => {
  await page.goto('/habits?habit=lanterns-courtyard-defence-trapwire&later=1')
  await expect(page.locator('main')).not.toContainText('You called')
  await page.goto('/habits?habit=kettles-rooftops-defence-alarmbot')
  await enter(page.locator('summary').filter({ hasText: 'Guess' }))
  await enter(page.getByRole('button', { name: 'Still there', exact: true }))
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', 'unclear')
  await expect(page.locator('[data-later]')).toContainText('Your guess: Still there')
  await expect(page.locator('main')).not.toContainText('You called')
})

test('both counts focus Every round and misses only filter the boxes and table', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits?habit=geese-pondside-alarm')
  const heading = page.locator('#hb-rounds')
  const misses = page.getByRole('button', { name: 'Only the misses' })
  const jump = async (n: number) => {
    const link = page.getByRole('link', { name: 'See these ' + n + ' rounds' })
    await expect(link).toHaveAttribute('href', '#hb-rounds')
    const size = (await link.boundingBox())!
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(48)
    await enter(link)
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport()
  }
  await jump(50)
  await enter(misses, 'Space')
  await expect(misses).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.hb-box')).toHaveCount(20)
  await expect(page.locator('.hb-box[data-hit=true], [data-match^=later]')).toHaveCount(0)
  await expect(page.locator('[data-early]')).toContainText('30 of 50')
  await enter(page.locator('.hb-words').getByRole('button', { name: /^Open the later/ }))
  await jump(20)
  await expect(page.locator('[data-match^=later] .hb-box')).toHaveCount(8)
  await enter(page.getByRole('button', { name: 'Show as a table' }))
  await expect(page.locator('.hb-table tbody tr')).toHaveCount(28)
  await expect(page.locator('.hb-table tbody')).not.toContainText('Yes')
  await expect(page.locator('[data-later]')).toContainText('12 of 20')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  await enter(page.locator('summary').filter({ hasText: 'All habits' }))
  await enter(page.getByRole('button', { name: /^Show all \d+ habits/ }))
  await enter(page.locator('.hb-all button').filter({ hasText: 'The Swans' }).first())
  await expect(misses).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.hb-box')).toHaveCount(50)
})

test('an opposite note needs an explicit menu choice or a new line', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/habits')
  await enter(page.locator('#hb-old'))
  const form = page.getByRole('form', { name: 'Check an old note' })
  const text = form.getByRole('textbox')
  const check = form.getByRole('button', { name: 'Check this note' })
  const result = form.locator('[data-note]')
  await text.fill('Teapots courtyard defence no turret')
  await enter(check)
  await expect(result).toHaveAttribute('data-note', 'unmatched')
  await expect(result).toContainText('Take out "no" or use the menus.')
  await expect(form).not.toContainText('Still true.')
  await enter(check)
  await expect(result).toHaveAttribute('data-note', 'unmatched')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await fits(page)
  }
  await form.getByLabel('Near').selectOption('Bakery door')
  await expect(result).toHaveCount(0)
  await enter(form.getByRole('button', { name: 'Check menu choices' }))
  await expect(result).toContainText('Still true.')
  await text.fill('Teapots courtyard defence DON\u2019T use turret')
  await enter(check)
  await expect(result).toHaveAttribute('data-note', 'unmatched')
  const harmless = 'Teapots courtyard defence turret notebook'
  await text.fill(harmless)
  await enter(check)
  await expect(form).toContainText('Did not match notebook')
  await expect(result).toContainText('Still true.')
  await text.fill(harmless + '\nTeapots courtyard defence no turret')
  await enter(form.getByRole('button', { name: 'Check these notes' }))
  await expect(result).toHaveText(['Could not match this line.', 'Could not match this line.'])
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
