import { expect, test } from '@playwright/test'
import { enter, finish, fits, lock, openTabs, press, sayIt } from './help.ts'

test.use({ reducedMotion: 'reduce' })

test('coach and players compare the code from drawing with both cards', async ({ context }) => {
  const { coach, players, faults } = await openTabs(context, { big: false })
  await sayIt(coach, 'Wait here.')
  const phone = players[0]!
  await expect(lock(phone)).toBeVisible()
  const line = phone.getByText(/^Coach's answers are locked\. Code /)
  for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1366, 768]] as const) {
    await phone.setViewportSize({ width, height })
    await phone.evaluate(async () => { await document.fonts.ready })
    await expect(line).toBeVisible()
    await fits(phone)
    const positions = () => Promise.all([phone.locator('svg.drawing'), phone.getByLabel(/No drawing/), lock(phone)].map(el => el.boundingBox()))
    const withCode = await positions()
    expect(withCode).not.toContain(null)
    await line.evaluate(el => el.setAttribute('hidden', ''))
    expect(await positions()).toEqual(withCode)
    await line.evaluate(el => el.removeAttribute('hidden'))
  }
  const code = (await line.textContent())!.slice(-9)
  expect(code).toMatch(/^[2-9A-HJKM-NP-Z]{4} [2-9A-HJKM-NP-Z]{4}$/)
  await expect(coach.locator('.sealed')).toContainText('Code ' + code)
  await expect(phone.locator('main')).not.toContainText('One person clears')
  await phone.reload()
  await expect(phone.locator('.seat-head')).toContainText(code)
  await Promise.all(players.map(async page => {
    await enter(page.getByRole('button', { name: 'Stay here' }))
    await enter(lock(page))
  }))
  await expect(line).toContainText(code)
  await press(coach, 'Show all five')
  await expect(phone.getByRole('heading', { name: 'Look up' })).toBeVisible()
  // One tab lost its copy. Another kept a different fingerprint.
  for (const [i, page] of players.slice(1, 3).entries()) {
    await expect(page.getByRole('heading', { name: 'Look up' })).toBeVisible()
    await page.evaluate(index => {
      const key = Object.keys(sessionStorage).find(k => k.startsWith('duck-seen-seal-'))!
      const hash = JSON.parse(sessionStorage.getItem(key)!) as string
      if (!index) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, JSON.stringify((hash[0] === 'a' ? 'b' : 'a') + hash.slice(1)))
    }, i)
  }
  await press(coach, 'Finish with these words')
  await finish(coach)
  for (const page of [coach, phone]) {
    await expect(page.getByText('Same code as before anyone drew: ' + code)).toBeVisible()
    await fits(page)
  }
  await expect(players[1]!.getByText('Code ' + code, { exact: true })).toBeVisible()
  await expect(players[2]!.getByText('The code changed after you drew. Do not trust this card.', { exact: true })).toBeVisible()
  await expect(players[2]!.locator('main')).not.toContainText('Use this card')
  for (const page of players.slice(1, 3)) await expect(page.locator('main')).not.toContainText('Same code')
  expect(faults).toEqual([])
})
