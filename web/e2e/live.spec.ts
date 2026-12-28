import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { finish, lock, press, sayIt, whole } from './help.ts'
import { liveRound, savedSession, words } from './walk.ts'

const liveURL = process.env.LIVE_URL
test.skip(!liveURL, 'Run pnpm e2e:live. It starts the room server on this computer.')

test('seven devices play one live round and keep their own seats through a drop and reload', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'This test sets all seven device sizes itself.')
  test.setTimeout(90_000)
  const coachContext = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' })
  try {
    const coach = await coachContext.newPage()
    await coach.goto(new URL('/coach', liveURL).href)
    await liveRound(coach, options => browser.newContext(options), true)
  } finally {
    await coachContext.close()
  }
})

test('a live room takes every word that the phone offers', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'One size is enough for the words.')
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ reducedMotion: 'reduce' })))
  try {
    const [coach, player] = await Promise.all(contexts.map(c => c.newPage())) as [Page, Page]
    await coach.goto(new URL('/coach', liveURL).href)
    await player.goto((await coach.locator('.doors a').first().getAttribute('href'))!)
    await expect(player.getByRole('heading', { name: 'You are seat 1' })).toBeVisible()
    const linked = 'a'.repeat(139) + '-b'
    await sayIt(coach, linked)
    await expect(coach.getByRole('alert')).toContainText('140')
    await coach.getByLabel('One sentence for tomorrow').fill(linked + ' Go!')
    await press(coach, /Lock the words/)
    await expect(coach.getByRole('alert')).toContainText('140')
    await coach.getByLabel('One sentence for tomorrow').fill('Go-around, GO-AROUND! ここで待つ!')
    await press(coach, /Lock the words/)
    await press(player, 'Stay here')
    await lock(player).click()
    await expect(player.getByRole('heading', { name: /Which word/ })).toBeVisible()
    const [first, ...pieces] = await player.locator('button.word').allTextContents()
    expect(first).toBe('Go-around,')
    expect(pieces.length).toBeGreaterThan(0)
    for (const piece of pieces) expect('ここで待つ').toContain(piece)
    for (const width of [320, 390, 768, 1366]) {
      await player.setViewportSize({ width, height: 844 })
      await whole(player)
    }
    await player.getByRole('button', { name: 'Go-around,', exact: true }).press('Enter')
    await press(player, 'I took it this way')
    await expect(player.getByRole('heading', { name: 'Locked in', exact: true })).toBeVisible()
    await expect(player.getByRole('alert')).toHaveCount(0)
  } finally {
    await Promise.all(contexts.map(c => c.close()))
  }
})

/** A live room played to its last page. */
async function finishedRoom(context: BrowserContext) {
  const coach = await context.newPage()
  await coach.goto(new URL('/coach', liveURL).href)
  await expect(coach.locator('.doors a')).toHaveCount(6)
  const links = await coach.locator('.doors a').evaluateAll(all => all.slice(0, 5).map(a => (a as HTMLAnchorElement).href))
  const players = await Promise.all(links.map(async link => {
    const page = await context.newPage()
    await page.goto(link)
    await expect(page.getByRole('heading', { name: /You are seat/ })).toBeVisible()
    return page
  }))
  await sayIt(coach, words)
  await Promise.all(players.map(async page => {
    await press(page, 'Stay here')
    await lock(page).click()
  }))
  await press(coach, 'Show all five')
  await press(coach, 'Finish with these words')
  await finish(coach)
  return coach
}

test('a saved session waits for a new arrow, opens again and can be deleted', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'This test sets the visitor sizes itself.')
  test.setTimeout(90_000)
  const coachContext = await browser.newContext({ reducedMotion: 'reduce' })
  const visitorContext = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' })
  try {
    await savedSession(await finishedRoom(coachContext), visitorContext, true)
  } finally {
    await Promise.all([coachContext.close(), visitorContext.close()])
  }
})

test('the last page can still delete its session after the room closes, with storage off', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'One size is enough for this.')
  test.setTimeout(90_000)
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  await context.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('duck-saved-')) throw new DOMException('full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  try {
    const coach = await finishedRoom(context)
    await press(coach, 'Save for someone new')
    await expect(coach.getByText('Storage is off. Keep this page open to delete the session.')).toBeVisible()
    // The server closes the room before its reply. The reply is lost once, so the coach needs the key again.
    await context.route('**/api/sessions/**', async route => { await route.fetch(); await route.abort() }, { times: 1 })
    await press(coach, 'Delete this session')
    await press(coach, 'Yes, delete it')
    await expect(coach.getByText('This room has closed.')).toBeVisible()
    await expect(coach.getByText('The link may still work. Try deleting it again.')).toBeVisible()
    await press(coach, 'Delete this session')
    await press(coach, 'Yes, delete it')
    await expect(coach.getByText('This session is gone. The link no longer works.')).toBeVisible()
  } finally {
    await context.close()
  }
})
