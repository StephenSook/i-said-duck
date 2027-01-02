// The path that JUDGES.md gives, on the real room server, with one thing turned off at a time.
import { expect, test, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from '@playwright/test'
import { finish, lock, press, sayIt } from './help.ts'
import { liveRound, soloFromStart, words } from './walk.ts'

const site = process.env.LIVE_URL
const noDatabase = process.env.NO_DB_URL
test.skip(!site || !noDatabase, 'Run pnpm e2e:live. It starts one room server with a database and one without.')
test.beforeEach(({ browserName: _ }, info) => { test.skip(info.project.name !== 'laptop', 'One size is enough for these walks.') })
test.setTimeout(90_000)

type Fresh = (options?: BrowserContextOptions) => Promise<BrowserContext>
/** Every window of the walk gets the same fault, and all of them close at the end. */
async function walk(browser: Browser, base: string, fault: (context: BrowserContext) => Promise<void>, play: (fresh: Fresh) => Promise<void>) {
  const open: BrowserContext[] = []
  try {
    await play(async (options = {}) => {
      const context = await browser.newContext({ baseURL: base, reducedMotion: 'reduce', ...options })
      open.push(context)
      await fault(context)
      return context
    })
  } finally { await Promise.all(open.map((context) => context.close())) }
}

/** The example, the full round with its card, and the page for judges. */
async function alone(fresh: Fresh) {
  const page = await (await fresh()).newPage()
  const thrown: string[] = []
  page.on('pageerror', (e) => thrown.push(e.message))
  await page.goto('/')
  await press(page, 'Play the example')
  await expect(page.getByRole('dialog', { name: /Example/ })).toContainText('Seat 2 has the job.')
  await page.goto('/judges')
  await expect(page.locator('main h1')).toHaveText(/for judges/i)
  await page.goto('/')
  await soloFromStart(page, (control) => control.click())
  await press(page, 'Copy for team chat')
  expect(thrown).toEqual([])
}
const coachPage = async (fresh: Fresh): Promise<Page> => {
  const coach = await (await fresh()).newPage()
  await coach.goto('/coach')
  await expect(coach.locator('.doors a')).toHaveCount(6)
  return coach
}

test('with the fonts off, a judge finishes alone and in a live room', async ({ browser }) => {
  let blocked = 0
  await walk(browser, site!, async (context) => { await context.route('**/fonts/**', (route) => { blocked++; return route.abort() }) }, async (fresh) => {
    await alone(fresh)
    await liveRound(await coachPage(fresh), fresh)
  })
  expect(blocked).toBeGreaterThan(0)
})

test('with the database off, a judge finishes alone and in a live room, and the card stays when the save fails', async ({ browser }) => {
  await walk(browser, noDatabase!, async () => {}, async (fresh) => {
    const coach = await coachPage(fresh)
    await alone(fresh)
    await liveRound(coach, fresh)
    const failed = coach.waitForResponse((r) => new URL(r.url()).pathname === '/api/sessions')
    await press(coach, 'Save for someone new')
    expect((await failed).status()).toBe(503)
    await expect(coach.getByRole('region', { name: 'Save for someone new' }).getByRole('status')).toHaveText('The room server could not do that. Try again.')
    await expect(coach.locator('.print')).toBeVisible()
    await expect(coach.getByRole('button', { name: 'Save for someone new' })).toBeEnabled()
  })
})

for (const how of ['refuses', 'never answers'] as const) test(`with all our server code and the database off, a judge finishes alone on made-up rounds, when it ${how}`, async ({ browser }) => {
  const asked: string[] = []
  await walk(browser, noDatabase!, async (context) => {
    // Everything the Worker runs. What is left is plain files.
    await context.route(/\/(api|solo)\//, (route) => { asked.push(new URL(route.request().url()).pathname); if (how === 'refuses') return route.abort() })
  }, async (fresh) => {
    await alone(fresh)
    const page = await (await fresh()).newPage()
    await page.goto('/')
    await expect(page.getByText('This copy runs on a made-up map with made-up teams.')).toBeAttached()
  })
  // One small question for each page that was opened, and nothing else.
  expect(asked).toEqual(Array(4).fill('/solo/now'))
})

// Past 100,000 requests in a day, Cloudflare answers for every address that runs our code, and still sends the plain files.
test('when the day\'s requests are used up, a judge still finishes alone and in a practice room', async ({ browser }) => {
  let turnedAway = 0
  await walk(browser, noDatabase!, async (context) => {
    await context.route(/\/(api|solo)\//, (route) => { turnedAway++; return route.fulfill({ status: 429, contentType: 'text/plain', body: 'error code: 1027' }) })
  }, async (fresh) => {
    await alone(fresh)
    await practice(await fresh())
  })
  expect(turnedAway).toBeGreaterThan(0)
})

test('with the room server off, a judge finishes alone and in a practice room, also when it stops while a live room is open', async ({ browser }) => {
  let off = false
  let blocked = 0
  const lines: { close(): Promise<void> }[] = []
  await walk(browser, site!, async (context) => {
    await context.route('**/api/**', (route) => { if (!off) return route.continue(); blocked++; return route.abort() })
    await context.routeWebSocket('**/api/**', (socket) => { if (off) return socket.close(); lines.push(socket); socket.connectToServer() })
  }, async (fresh) => {
    const before = await coachPage(fresh)
    await expect.poll(() => lines.length).toBe(1)
    off = true
    await lines[0]!.close()
    await expect(before.getByText('Trying to join again.')).toBeVisible()
    await alone(fresh)
    await practice(before.context(), true)
  })
  expect(blocked).toBeGreaterThan(0)
})

test('a new room that does not open never costs the coach the room they had', async ({ browser }) => {
  let off = false
  let slow = 0
  await walk(browser, site!, async (context) => {
    await context.route('**/api/rooms', async (route) => {
      if (off) return route.abort()
      await new Promise((done) => setTimeout(done, slow))
      await route.continue().catch(() => {})
    })
  }, async (fresh) => {
    const before = await coachPage(fresh)
    const links = (page: Page) => page.locator('.doors a').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))
    await expect(before.locator('.doors a')).toHaveCount(6)
    const first = await links(before)
    off = true
    const coach = await before.context().newPage()
    await coach.goto('/coach')
    await press(coach, 'Open a new room')
    await expect(coach.getByText('The live room did not open.')).toBeVisible()
    // The coach's address still offers the first room, and so does this page.
    const address = coach.url()
    await coach.goto('/coach')
    await expect(coach.getByRole('button', { name: 'Go back to your room' })).toBeVisible({ timeout: 5000 })
    await coach.goto(address)
    await expect(coach.getByText('The live room did not open.')).toBeVisible()
    await press(coach, 'Go back to your room')
    await expect(coach.getByText('The live room did not open.')).toHaveCount(0)
    await expect(coach.locator('.doors a')).toHaveCount(6)
    expect(await links(coach)).toEqual(first)
    await coach.goto('/coach')
    await press(coach, 'Open a new room')
    await expect(coach.getByText('The live room did not open.')).toBeVisible()
    off = false
    // A late answer does not take the coach out of the room they went back to.
    slow = 1500
    const practiceRoom = coach.url()
    await coach.waitForTimeout(450)
    await press(coach, 'Try again')
    await expect(coach.getByText('Opening the room.')).toBeVisible()
    await press(coach, 'Go back to your room')
    await coach.waitForTimeout(2200)
    expect(await links(coach)).toEqual(first)
    slow = 0
    await coach.goto(practiceRoom)
    await press(coach, 'Try again')
    await expect(coach.locator('.doors[data-live=true] a')).toHaveCount(6)
    const second = await links(coach)
    expect(second).not.toEqual(first)
    await coach.goto('/coach')
    await press(coach, 'Go back to your room')
    await expect(coach.locator('.doors a')).toHaveCount(6)
    expect(await links(coach)).toEqual(second)
  })
})

test('with storage blocked, a new room that does not open still leaves the way back', async ({ browser }) => {
  let off = false
  await walk(browser, site!, async (context) => {
    await context.addInitScript(() => { Storage.prototype.setItem = () => { throw Error('blocked') } })
    await context.route('**/api/rooms', (route) => off ? route.abort() : route.continue())
  }, async (fresh) => {
    const coach = await coachPage(fresh)
    const links = () => coach.locator('.doors a').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))
    const first = await links()
    off = true
    for (const after of ['the menu', 'a failed new room']) {
      await coach.getByRole('link', { name: 'Coach room' }).first().click()
      if (after === 'a failed new room') {
        await press(coach, 'Open a new room')
        await expect(coach.getByText('The live room did not open.')).toBeVisible()
      }
      await press(coach, 'Go back to your room')
      await expect(coach.locator('.doors[data-live=true] a')).toHaveCount(6)
      expect(await links()).toEqual(first)
    }
  })
})

/** The coach's page opens a room in this browser, and the five seats and the big screen join it in other tabs. */
async function practice(context: BrowserContext, saved = false) {
  const coach = await context.newPage()
  await coach.goto('/coach')
  // A live room that was open in this browser comes first. The judge asks for a new one.
  if (saved) await press(coach, 'Open a new room')
  const doors = coach.locator('.doors a')
  await expect(doors).toHaveCount(6)
  const links = await doors.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))
  const tabs = await Promise.all(links.map(async (link) => { const tab = await context.newPage(); await tab.goto(link); return tab }))
  const [players, big] = [tabs.slice(0, 5), tabs[5]!]
  await expect(big.getByText('5 of 5 are here.')).toBeVisible()
  await sayIt(coach, words)
  for (const player of players) {
    await press(player, 'Stay here')
    await lock(player).click()
  }
  await press(coach, 'Show all five')
  await expect(big.locator('[data-arrow]')).toHaveCount(5)
  await press(coach, 'Finish with these words')
  await finish(coach)
  await expect(coach.locator('.print')).toBeVisible()
}
