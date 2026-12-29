import type { Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Read the keys without mounting the app or running the route loaders.
export function destinations(source: string) {
  const file = ts.createSourceFile('main.tsx', source, ts.ScriptTarget.Latest)
  const pages = file.statements.filter(ts.isVariableStatement)
    .flatMap(s => [...s.declarationList.declarations])
    .find(d => ts.isIdentifier(d.name) && d.name.text === 'PAGES')?.initializer
  assert(pages && ts.isObjectLiteralExpression(pages), 'Cannot read the router')
  const paths = pages.properties.map(p => {
    assert(ts.isPropertyAssignment(p) && ts.isStringLiteral(p.name), 'Expected a literal route')
    return p.name.text === '*' ? '/missing' : p.name.text
  })
  assert(paths.includes('/') && new Set(paths).size === paths.length, 'Empty or duplicate routes')
  return paths
}
export const routes = destinations(readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8'))
export function floor(seen: Set<string>, expected = routes) {
  const missing = expected.filter((route) => !seen.has(route))
  return missing.length ? ['missing routes ' + missing.join(', ')] : []
}

export async function open(page: Page, path: string) {
  await page.goto(path)
  await page.locator('main').waitFor()
  // The habit page asks for its counts after it opens.
  await page.waitForLoadState('networkidle')
}

export function monitor(page: Page, strict = false) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console ' + m.text())
  })
  page.on('pageerror', (e) => errors.push('exception ' + e.message))
  // Leaving a page while a file still loads cancels that file. The browser does that, it is not a fault.
  page.on('requestfailed', (r) => {
    if (strict || r.failure()?.errorText !== 'net::ERR_ABORTED') errors.push('request ' + r.url() + ' ' + r.failure()?.errorText)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url())
  })
  return errors
}

export async function audit(page: Page, errors: string[], needsMap = false) {
  const list = await page.evaluate(async (required) => {
    await document.fonts.ready
    const faults: string[] = []
    const visible = [
      document.body.innerText,
      ...Array.from(document.querySelectorAll('input,textarea,select'), (el) => (el as HTMLInputElement).value),
    ].join(' ')
    for (const token of ['NaN', 'undefined', 'null', '[object', 'Infinity']) {
      if (visible.includes(token)) faults.push(token)
    }
    if (document.documentElement.scrollWidth > innerWidth) {
      const header = document.querySelector('header')
      const main = document.querySelector('main')
      if (header && header.scrollWidth > innerWidth) faults.push('overflow navigation')
      if (main && main.scrollWidth > innerWidth) faults.push('overflow content')
      if (!faults.some((f) => f.startsWith('overflow'))) faults.push('overflow')
    }
    // The table keeps the previous form mounted so Change paths can restore it. A closed dialog stays in the page, unseen, for less than one frame.
    const maps = document.querySelectorAll<SVGSVGElement>('svg.map:not(.practice form.hidden svg, dialog:not([open]) svg, details:not([open]) svg)')
    if (required && !maps.length) faults.push('missing map')
    for (const map of maps) {
      if (
        !map.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        !map.clientWidth ||
        !map.clientHeight ||
        !Array.from(map.querySelectorAll<SVGPathElement>(':scope > path')).some(
          (p) => p.getTotalLength() > 0 && p.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        )
      )
        faults.push('empty map')
    }
    for (const img of document.images) {
      try {
        // A picture further down only loads when somebody scrolls near it. Ask for it now, and never wait for ever.
        img.loading = 'eager'
        await Promise.race([img.decode(), new Promise((_, late) => setTimeout(late, 5000))])
      } catch {
        faults.push('picture ' + img.src)
      }
    }
    return faults
  }, needsMap)
  return [...list, ...errors.splice(0)]
}

// Preserve the original target. A second click must not operate a replacement
// button in the next screen. Count nonvisual effects as well as UI changes.
export async function twice(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true })
  await button.waitFor()
  return button.evaluate(async (el) => {
    if ((el as HTMLButtonElement).disabled) throw Error('Disabled ' + el.textContent)
    // The router numbers its steps. A press that takes two of them did its work twice, however slow the page is.
    const step = () => Number((history.state as { idx?: number } | null)?.idx ?? 0)
    const from = step()
    const state = () =>
      JSON.stringify([
        document.body.innerText,
        Array.from(document.querySelectorAll('[aria-pressed]'), (n) => n.getAttribute('aria-pressed')),
        document.querySelectorAll('[data-arrow]').length,
        document.body.dataset.effects,
      ])
    const click = async () => {
      ;(el as HTMLElement).click()
      await new Promise((resolve) => setTimeout(resolve, 40))
      return state()
    }
    const before = state()
    const address = location.href
    const once = await click()
    // Only the address changed, so the page itself is still on its way.
    const moved = location.href
    const waiting = before === once && address !== moved
    if (!el.isConnected) {
      // A removed target cannot receive a second user activation.
      ;(el as HTMLElement).click()
      return ''
    }
    const after = await click()
    // A deferred router commit can appear only in the second snapshot.
    // Count two transitions only when the first one was observed.
    if (step() - from > 1 || (address !== moved && moved !== location.href)) return 'duplicate'
    if (!waiting && before !== once && once !== after) return 'duplicate'
    return ''
  })
}

export function reconcile(found: Set<string>, known: Record<string, string>, short: boolean) {
  const stale = Object.keys(known).filter((key) => (!short || key.startsWith('360 ')) && !found.has(key))
  const unexpected = [...found].filter((key) => !Object.hasOwn(known, key))
  return [...stale.map((key) => 'Stale fault ' + key), ...unexpected.map((key) => 'Unexpected ' + key)]
}

export async function prove(page: Page) {
  const errors = monitor(page)
  await page.route('**/missing.png', (route) => route.abort())
  await page.route('**/bad', (route) => route.fulfill({ status: 503 }))
  const plants: Record<string, string> = {
    console: '<script>console.error("broken")</script>',
    exception: '<script>throw Error("broken")</script>',
    request: '<img src="http://localhost/missing.png">',
    HTTP: '<img src="http://localhost/bad">',
    picture: '<img src="data:image/png,invalid">',
    overflow: '<div style="width:200vw">wide</div>',
    'empty map': '<svg class="map"><defs></defs></svg>',
    'missing map': '<main>Draw here</main>',
    duplicate: '<button onclick="this.innerText=Number(this.innerText)+1">0</button>',
    ...Object.fromEntries(['NaN', 'undefined', 'null', '[object', 'Infinity'].map((t) => [t, '<p>' + t + '</p>'])),
  }
  const missed: string[] = []
  for (const [key, html] of Object.entries(plants)) {
    errors.length = 0
    await page.setContent('<!doctype html>Made up for testing' + html)
    const faults = await audit(page, errors, key === 'missing map')
    if (key === 'duplicate') faults.push(await twice(page, '0'))
    if (!faults.some((f) => f.startsWith(key))) missed.push(key)
  }
  const inDialog = async (state: string) => {
    errors.length = 0
    await page.setContent('<!doctype html>Made up for testing<dialog ' + state + '>' + plants['empty map'] + '</dialog>')
    return (await audit(page, errors)).includes('empty map')
  }
  if (!(await inDialog('open'))) missed.push('empty map in an open dialog')
  if (await inDialog('')) missed.push('map in a closed dialog')
  // A slow machine changes the address first and the page later. That is one step, unless the second press took another.
  const late = (steps: string) =>
    '<!doctype html><button onclick="' + steps + ';setTimeout(()=>{document.body.innerText=\'Shown\'},60)">Go</button>'
  const step = "history.pushState({idx:(history.state?.idx??0)+1},'','#'+((history.state?.idx??0)+1))"
  await page.goto('about:blank')
  await page.setContent(late('if(!this.done){this.done=1;' + step + '}'))
  if (await twice(page, 'Go')) missed.push('one slow step')
  await page.goto('about:blank')
  await page.setContent(late(step))
  if (!(await twice(page, 'Go'))) missed.push('two slow steps')
  if (!floor(new Set()).length) missed.push('zero visits')
  if (!floor(new Set(routes.slice(1))).length) missed.push('below floor')
  if (!reconcile(new Set(), { '360 old': 'fixed' }, true).length) missed.push('stale known fault')
  if (!reconcile(new Set(['new']), {}, false).length) missed.push('unlisted fault')
  const count = Object.keys(plants).length + 8
  console.log(count, 'planted,', count - missed.length, 'caught')
  assert.deepEqual(missed, [])
  await page.close()
}
