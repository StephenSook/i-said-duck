import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Browser, BrowserContextOptions, Page } from '@playwright/test'
import { healthBuild } from './check_live.ts'
import { ENDS } from './ends.ts'
import { madeUpOnly, matchesOpen } from './made_up_only.ts'

export function address(args: string[]) {
  const [site] = args
  if (args.length !== 1 || !site || !/^https:\/\/[^/@?#\\\s]+\/?$/i.test(site) &&
    !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/.test(site)) return null
  return URL.parse(site)?.origin ?? null
}

type Mode = 'all' | '--solo' | '--robot'
type Part = [string, () => Promise<void>, (() => string)?]

// Only the fixed part names reach the terminal. Browser exceptions can contain private links.
export async function runParts(parts: Part[], print = console.log) {
  const failed: string[] = []
  if (!parts.length) failed.push('no parts')
  for (const [name, run, detail] of parts) {
    const start = performance.now()
    let result = 'ok'
    try { await run() } catch {
      failed.push(name)
      result = 'failed'
    }
    const note = detail?.()
    print(`${name} ${result} ${((performance.now() - start) / 1000).toFixed(2)}s${note ? ' ' + note : ''}`)
  }
  print(failed.length ? 'live walk failed: ' + failed.join(', ') : 'live walk ok')
  return failed.length ? 1 : 0
}

export async function removeSaved(site: string, saved: { id: string, deleteKey: string },
  send: (url: string, options: RequestInit) => Promise<Response> = fetch) {
  const reply = await send(site + '/api/sessions/' + saved.id, {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + saved.deleteKey },
    redirect: 'error', signal: AbortSignal.timeout(5000),
  })
  return reply.status === 204 || reply.status === 404
}

/** Whether the robot may play in this room: true for made-up rounds only. False means that it holds match rounds and the site says that everyone gets them.
 *  Anything else is a fault: an empty room, or match rounds that the site did not speak of. */
export function onlyKnown(habits: { id: string }[], known: Set<string>, madeUp: boolean) {
  if (habits.length && habits.every(h => known.has(h.id))) return true
  if (!habits.length || madeUp) throw Error('this room holds other rounds than the site says')
  return false
}

type Walk = typeof import('../web/e2e/walk.ts')

/**
 * Main is often ahead of the live site. The walk must match the pages that are live, or every new page is a false alarm.
 * So the hourly robot takes the walk from the commit that /api/health names. It needs the full history.
 */
async function liveWalk(build: string): Promise<Pick<Walk, 'solo' | 'liveRound' | 'savedSession'> & { remove: () => void }> {
  const git = (...args: string[]) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'] })
  const dir = join(import.meta.dirname, '../web/.live-build')
  const remove = () => { try { git('worktree', 'remove', '--force', dir) } catch { /* It was never made. */ } }
  try {
    git('cat-file', '-e', build + ':web/e2e/walk.ts')
  } catch {
    // Builds from before this walk have one more button after the fifth lock.
    const { solo, liveRound, savedSession, oldHolds } = await import('../web/e2e/walk.ts')
    const { answerAllFive } = await import('../web/e2e/help.ts')
    return {
      remove, liveRound, savedSession, solo: (page, activate) => solo(page, activate, async () => {
        await answerAllFive(page, Array(5).fill('stay'), activate)
        const show = page.getByRole('button', { name: 'Show all five' })
        const held = page.getByRole('heading', { name: oldHolds })
        await show.or(held).first().waitFor()
        if (await show.isVisible()) await activate(show)
        await held.waitFor()
      }),
    }
  }
  remove()
  git('worktree', 'add', '--detach', dir, build)
  try {
    const { solo, liveRound, savedSession } = await import(pathToFileURL(join(dir, 'web/e2e/walk.ts')).href) as Walk
    return { solo, liveRound, savedSession, remove }
  } catch (error) {
    remove()
    throw error
  }
}

async function walk(browser: Browser, site: string, mode: Mode) {
  let { solo, liveRound, savedSession } = await import('../web/e2e/walk.ts') as Pick<Walk, 'solo' | 'liveRound' | 'savedSession'>
  const { tab } = await import('../web/e2e/help.ts')
  const { floor, monitor, open, routes } = await import('../web/e2e/robot/audit.ts')
  const laptop = { width: 1366, height: 768 }
  const phone = { width: 390, height: 844 }
  let requests = 1 // The initial check that the address answers.
  let blocked = 0
  let sockets = 0
  let rooms = 0
  let sessions = 0
  let unexpected = false
  let opened = false
  let removed = false
  const fresh = async (options: BrowserContextOptions = {}) => {
    const context = await browser.newContext({
      baseURL: site, viewport: laptop, reducedMotion: 'reduce', serviceWorkers: 'block', ...options,
    })
    context.setDefaultTimeout(5000)
    context.on('request', request => {
      requests++
      if (new URL(request.url()).origin !== site) unexpected = true
    })
    context.on('response', reply => {
      if (reply.status() === 201 && reply.url() === site + '/api/rooms') opened = true
    })
    context.on('page', page => page.on('websocket', socket => {
      sockets++
      if (new URL(socket.url()).origin.replace(/^ws/, 'http') !== site) unexpected = true
    }))
    await context.route('**/*', route => {
      const request = route.request()
      const { origin, pathname } = new URL(request.url())
      // The robot is a normal visitor, so it never opens the judge link.
      if (origin !== site || pathname.startsWith('/solo/judge') ||
          (request.method() === 'POST' && pathname === '/api/rooms' && ++rooms > 1) ||
          (request.method() === 'POST' && pathname === '/api/sessions' && ++sessions > 1)) {
        unexpected = true
        return route.abort()
      }
      return route.continue()
    })
    return context
  }

  async function alone(touch: boolean, offline = false) {
    const context = await fresh(touch ? { viewport: phone, hasTouch: true, isMobile: true } : {})
    try {
      const page = await context.newPage()
      if (offline) {
        const api = (url: URL) => /^\/api(?:\/|$)/.test(url.pathname)
        await context.route(api, route => { blocked++; return route.abort() })
        await context.routeWebSocket(api, socket => socket.close())
      }
      await solo(page, touch ? async target => {
        // The site treats two taps at the same spot within 400 ms as one.
        await page.waitForTimeout(410)
        await target.tap()
      } : async target => {
        await tab(page, target)
        await page.keyboard.press(await target.evaluate(el => el.matches('input[type=checkbox]')) ? 'Space' : 'Enter')
      })
      // Solo normally needs no API call. Check that the block actually works.
      if (offline) {
        const answered = await page.evaluate(() => fetch('/api/health').then(() => true, () => false))
        if (answered || !blocked) throw Error()
      }
    } finally {
      await context.close()
    }
  }

  // A page gives up on a slow answer sooner than we do, and then shows made-up rounds. So look at what a visitor gets.
  const matchesSeen = async () => {
    if (Date.now() >= ENDS) return
    const context = await fresh()
    try {
      const page = await context.newPage()
      await page.goto('/')
      await page.getByText('Match data: GRID', { exact: true }).waitFor()
    } finally {
      await context.close()
    }
  }

  let coach: Page | undefined
  const pages = async () => {
    const seen = new Set<string>()
    for (const path of routes) {
      const context = await fresh()
      const page = await context.newPage()
      const errors = monitor(page, true)
      try {
        await open(page, path)
        if (path === '/coach') coach = page
        if (!errors.length && new URL(page.url()).pathname === path) seen.add(path)
      } catch {
        // Keep checking the other pages. The missing path fails the count below.
      } finally {
        if (page !== coach) await context.close()
      }
    }
    if (!seen.size || floor(seen).length || unexpected) throw Error()
  }

  let finished = false
  const room = async () => {
    if (!coach || rooms !== 1) throw Error()
    await liveRound(coach, fresh)
    finished = true
  }
  let cleanup = ''
  const session = async () => {
    if (!coach || !finished) throw Error()
    const visitor = await fresh({ viewport: { width: 320, height: 844 } })
    // Keep the save reply in memory even if the page fails before showing its delete button.
    const receipt = coach.waitForResponse(r => r.url() === site + '/api/sessions' && r.request().method() === 'POST')
      .then(r => r.json()).catch(() => null)

    try {
      await savedSession(coach, visitor)
      removed = true
    } catch {
      if (sessions) cleanup = '(delete unconfirmed)'
      const saved = await receipt
      if (saved && /^[\w-]{22}$/.test(saved.id) && /^[\w-]{22}$/.test(saved.deleteKey)) {
        requests++
        if (await removeSaved(site, saved)) { removed = true; cleanup = '(backup delete confirmed)' }
      }
      throw Error()
    } finally {
      await visitor.close()
    }
  }
  // Only deleting the saved session removes a room, so a walk that breaks before that leaves it.
  const left = () => (opened && !removed ? '(one room was left open. It empties itself after a day)' : '')
  let build = ''
  if (mode !== 'all') {
    // The robot plays made-up rounds only. The pages may show match files to everyone while live rooms stay made up, so the room itself must say what it holds.
    // It skips the room only when match files are on for everyone and this room has them too. No clear answer fails the room.
    let six: boolean | null = null
    const skipped = () => (six === false ? '(skipped, match files are on for everyone, also in rooms)' : '')
    return runParts([
      ['health', async () => { build = await healthBuild(site) }],
      // The repository variable says that match files are on for everyone. Change it together with the switch.
      ...(process.env.MATCHES === 'everyone' ? [['match files', async () => { await matchesOpen(site); await matchesSeen() }] satisfies Part] : []),
      ['solo touch', async () => {
        if (!build) throw Error()
        const live = await liveWalk(build);
        ({ solo, liveRound, savedSession } = live)
        try { await alone(true) } finally { live.remove() }
      }],
      ...(mode === '--robot' ? [
        ['room', async () => {
          const madeUp = await madeUpOnly(site)
          const { MADE_UP } = await import('../server/src/rounds.ts')
          const known = new Set(MADE_UP.habits.map(h => h.id))
          let habits: { id: string }[] = []
          coach = await (await fresh()).newPage()
          coach.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
            if (typeof payload === 'string' && payload.includes('"phase":"lobby"')) habits = JSON.parse(payload).view.habits
          }))
          await coach.goto('/coach')
          await coach.locator('.doors a').first().waitFor() // the page has opened its room by now
          // The switch can move after we asked it, so the room must hold only made-up rounds before anybody joins.
          six = onlyKnown(habits, known, madeUp)
          if (!six) return
          await room()
        }, skipped],
        // Saving the room and deleting it again is what removes the room.
        ['session', async () => { if (six !== false) await session() }, () => skipped() || [cleanup, left()].filter(Boolean).join(' ')],
      ] satisfies Part[] : []),
      ['requests', async () => { if (unexpected || rooms !== Number(mode === '--robot') || sessions !== Number(six)) throw Error() }],
    ])
  }
  return runParts([
    ['solo touch', () => alone(true)],
    ['solo keyboard', () => alone(false)],
    ['pages', pages],
    ['room', room],
    ['session', session, () => [cleanup, left()].filter(Boolean).join(' ')],
    ['solo without API', () => alone(true, true)],
    ['requests', async () => {
      if (unexpected || rooms !== 1 || sessions !== 1 || !sockets) throw Error()
    }, () => `(${requests - blocked} HTTP requests, ${sockets} WebSockets, ${rooms} room POST, ${sessions} session POST)`],
  ])
}

if (import.meta.main) {
  // --robot is the solo path and one six-seat round. --solo makes no room and saves no session.
  const args = process.argv.slice(2)
  const mode: Mode = args[0] === '--solo' || args[0] === '--robot' ? args[0] : 'all'
  const site = address(mode === 'all' ? args : args.slice(1))
  if (!site) {
    console.log('live walk failed: address')
    process.exit(1)
  }
  // Fail fast instead of waiting for a navigation timeout on every page.
  try {
    const response = await fetch(site, { redirect: 'manual', signal: AbortSignal.timeout(4000) })
    await response.body?.cancel()
  } catch {
    console.log('live walk failed: unreachable')
    process.exit(1)
  }
  // Do not start the Playwright test runner, its traces, or its debug logging.
  delete process.env.DEBUG
  delete process.env.PWDEBUG
  const stop = setTimeout(() => {
    console.log('live walk failed: timeout')
    process.exit(1)
  }, 86_000 - performance.now())
  try {
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch({ timeout: 8000 })
    // Allow time for the independent delete even if a browser action hangs.
    const deadline = setTimeout(() => { void browser.close().catch(() => {}) }, 74_000 - performance.now())
    try {
      process.exitCode = await walk(browser, site, mode)
    } finally {
      clearTimeout(deadline)
      await browser.close()
    }
  } catch {
    console.log('live walk failed: browser')
    process.exitCode = 1
  } finally {
    clearTimeout(stop)
  }
}
