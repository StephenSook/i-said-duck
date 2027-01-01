import type { Browser, Page } from '@playwright/test'
import { audit, monitor } from './audit.ts'
import { open, start } from './crawl.ts'

const actions = ['click', 'tap', 'type', 'key', 'drag', 'Back', 'Forward', 'reload', 'resize', 'offline', 'slow']
type Step = { action: string; pick: number }
const viewport = { width: 390, height: 844 }

export async function drawing(page: Page) {
  if (!(await page.locator('.drawing').count())) {
    await open(page, '/')
    await page.getByRole('button', { name: start }).click()
  }
  const map = page.locator('.drawing')
  await map.scrollIntoViewIfNeeded()
  const dot = (await map.locator('[data-dot="You"] > :is(rect, circle)').first().boundingBox())!
  return { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 }
}

/** The old page stays up for a moment after a press. Wait until nothing is loading, no part comes or goes for a tenth of a second, and nothing is still moving, such as a menu that swings shut. Small moves that loop for ever do not count. */
async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const quiet = () => {
          seen.disconnect()
          done()
        }
        let timer = setTimeout(quiet, 100)
        const seen = new MutationObserver(() => {
          clearTimeout(timer)
          timer = setTimeout(quiet, 100)
        })
        seen.observe(document.body, { childList: true, subtree: true })
        setTimeout(quiet, 2000)
      }),
  )
  await page.evaluate(() => {
    const moving = document.getAnimations().filter((move) => move.playState === 'running' && Number.isFinite(Number(move.effect?.getComputedTiming().endTime)))
    return Promise.race([Promise.allSettled(moving.map((move) => move.finished)).then(() => {}), new Promise<void>((done) => setTimeout(done, 2000))])
  })
}

async function act(page: Page, { action, pick }: Step) {
  const context = page.context()
  await settle(page)
  switch (action) {
    case 'click':
    case 'tap': {
      // Only what a person can see, reach and press. While a sheet is open, the page behind it is locked. So is a part marked inert.
      // A link to another site is left alone: what is wrong over there is not our fault.
      const sheet = page.locator('dialog:modal')
      const items = ((await sheet.count()) ? sheet.last() : page).locator('button:enabled:not([aria-disabled=true]),a:not([href^="http"]),input[type=radio],summary').and(page.locator(':not([inert], [inert] *)')).filter({ visible: true })
      const item = items.nth(pick % (await items.count()))
      if (action === 'tap') await item.tap()
      else await item.click()
      break
    }
    case 'type':
      if (!(await page.locator('textarea').count())) await open(page, '/together')
      await page.locator('textarea').pressSequentially('Wait ' + pick)
      break
    case 'key':
      await page.keyboard.press(['Enter', 'Tab', 'Escape', 'ArrowRight'][pick % 4]!)
      break
    case 'drag': {
      const { x, y } = await drawing(page)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + (pick % 60), y + (pick % 25), { steps: 5 })
      await page.mouse.up()
      break
    }
    case 'Back':
      await page.goBack()
      if (page.url() === 'about:blank') await page.goForward()
      break
    case 'Forward':
      await page.goForward()
      break
    case 'reload':
      await page.reload()
      break
    case 'resize':
      await page.setViewportSize({ width: 390 + (pick % 977), height: 640 + (pick % 300) })
      break
    case 'offline':
      await context.setOffline(true)
      try {
        await page.keyboard.press('Tab')
      } finally {
        await context.setOffline(false)
      }
      break
    case 'slow': {
      const session = await context.newCDPSession(page)
      await session.send('Network.enable')
      try {
        await session.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 80 + (pick % 100),
          downloadThroughput: 500000,
          uploadThroughput: 100000,
        })
        await page.reload()
      } finally {
        await session.detach()
      }
    }
  }
  await page.locator('main').waitFor()
}

async function replay(browser: Browser, baseURL: string, steps: Step[]) {
  const page = await browser.newPage({ baseURL, viewport, hasTouch: true })
  page.setDefaultTimeout(6000)
  const errors = monitor(page)
  let index = 0
  try {
    await open(page, '/')
    for (const step of steps) {
      index++
      await act(page, step)
      const faults = await audit(page, errors)
      if (faults.length) return { index, error: faults.join(', ') }
    }
  } catch (e) {
    return { index, error: String(e).split('\n')[0]! }
  } finally {
    await page.close()
  }
}

// Independent short walks keep exhaustive, length-first reduction feasible.
function* subsets(steps: Step[], n: number): Generator<Step[]> {
  if (!n) {
    yield []
    return
  }
  for (let i = 0; i <= steps.length - n; i++)
    for (const tail of subsets(steps.slice(i + 1), n - 1)) yield [steps[i]!, ...tail]
}

export async function monkey(browser: Browser, url: string, short: boolean) {
  const seed = Number(process.env.SEED ?? Date.now()) >>> 0
  console.log('SEED=' + seed)
  let state = seed
  const random = () => (state = (Math.imul(state, 1_664_525) + 1013904223) >>> 0)
  const count = short ? 12 : 300
  const bag: string[] = []
  for (let i = 0; i < count; i += 6) {
    if (i && i % 60 === 0) console.log(i, 'actions complete')
    const steps = Array.from({ length: 6 }, () => {
      if (!bag.length) bag.push(...actions)
      return { action: bag.splice(random() % bag.length, 1)[0]!, pick: random() % 10000 }
    })
    const failure = await replay(browser, url, steps)
    if (!failure) continue
    const prefix = steps.slice(0, failure.index)
    for (let n = 0; n <= prefix.length; n++)
      for (const trial of subsets(prefix, n)) {
        if ((await replay(browser, url, trial))?.error === failure.error)
          throw Error(failure.error + ' shortest from / ' + JSON.stringify(trial))
      }
    throw Error('Intermittent ' + failure.error + ' ' + JSON.stringify(prefix))
  }
  console.log(count, 'seeded actions')
}
