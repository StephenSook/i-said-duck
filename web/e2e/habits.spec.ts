import { expect, test, type Page } from '@playwright/test'
import { enter, TAB } from './help.ts'
import { everyView } from '../src/habits/count.ts'
import type { Files } from '../src/habits/join.ts'
import { files, habit, shipped } from '../src/habits/testing.ts'

const data = shipped()
const views = everyView(data)
// Read the explicit filter values and the supplied boxes without the page's selection or count helpers.
const look = (view: string) => Object.fromEntries(new URLSearchParams(view))
function expected(view: string) {
  const { team, map, side, ability, patch, weapon, comp, on, when } = look(view)
  const later = look(view).later === '1'
  const here = (row: { team: string; map: string; side: string }) =>
    row.team === team && row.map === map && row.side === side
  const source = data.habits.find(h => here(h) && h.ability === ability)
  const stand = data.depth?.stands?.find(s => here(s) && s.ability === ability)
  const boxes = (source?.boxes ?? []).filter(b => (!patch || patch === b.patch) &&
    (!weapon || weapon === b.weapon) && (!comp || comp === [...b.comp].sort().join(',')))
  const count = (part: string) => {
    const rows = boxes.filter(b => b.part === part)
    const hits = rows.filter(b => b.hit && (!when || when === b.window)).length
    return { hits, rounds: rows.length, text: hits + '/' + rows.length }
  }
  const first = count('early')
  const last = count('later')
  const mapped = later && last.rounds && (!first.rounds || on === 'later') ? 'later' : 'early'
  function result() {
    if (stand) return 'stand'
    if (source) {
      if (first.hits || (last.rounds && (later || !first.rounds))) return 'habit'
      return !first.rounds ? 'none' : first.rounds >= 30 ? 'never' : 'few'
    }
    if (data.weapons.some(w => here(w) && w.weapon === ability)) return 'weapon'
    const tried = data.tried.filter(here)
    if (ability === 'Operator' || ability === 'Odin') return tried.length ? 'few' : 'none'
    const info = data.abilities.find(a => a.ability === ability)
    if (info && !info.recorded) return 'unrecorded'
    const row = tried.find(t => t.ability === ability)
    if (!row?.used?.rounds) return 'none'
    if (row.used.rounds < 40) return 'few'
    if (!row.used.hits) return 'never'
    if (row.tested) return 'spread'
    return info?.kind === 'device' ? 'few' : 'unsearched'
  }
  const kind = result()
  const show = kind === 'habit'
  const note = data.oldNotes.find(n => n.habitId === source?.id)
  return {
    view, kind, note: note && note.keptBy + ' about ' + source!.team, laterOpen: later,
    // The card itself gives an open habit's numbers, so the note beside it comes only with a filter.
    noteShown: later && !(show && ![patch, weapon, comp, when].some(Boolean)),
    early: stand ? `${stand.early.hits}/${stand.early.rounds}` : show ? first.text : null,
    later: stand && later ? `${stand.later.hits}/${stand.later.rounds}` : show && later ? last.text : null,
    ring: show ? count(mapped).hits : null,
    others: show ? boxes.filter(b => b.part === mapped && b.stood && !b.hit && (!when || b.window === when)).length : null,
  }
}
const first = (why: string) => views.find(v => expected(v).kind === why)!
const card = (page: Page) => page.locator('[data-seen]')
const JUNK = /NaN|undefined|\[object|Infinity/

const DEAD = '?habit=lanterns-courtyard-defence-trapwire'
const ALIVE = '?habit=geese-pondside-alarm'
const UNCLEAR = '?habit=kettles-rooftops-defence-alarmbot'
const FAKE = '?habit=teapots-courtyard-defence-turret'

let faults: string[]
let allowed: RegExp | null
test.beforeEach(({ page }) => {
  faults = []
  allowed = null
  page.on('console', (m) => { if (m.type() === 'error') faults.push(m.text()) })
  page.on('pageerror', (e) => faults.push(e.message))
})
test.afterEach(async ({ page }) => {
  expect(faults.filter((f) => !allowed?.test(f))).toEqual([])
  await expect(page.locator('body')).not.toContainText(JUNK)
  expect(await tooWide(page), 'something sticks out at the side').toEqual([])
})

/** What sticks out on the right. It asks each part of the page, because a phone hides a page that is too wide by zooming out. */
const tooWide = (page: Page) => page.evaluate((width) => [...document.querySelectorAll('main, main *')]
  .filter((e) => e.getClientRects().length && !e.closest('.hb-table') && e.getBoundingClientRect().right > width + 0.5)
  .map((e) => `${e.tagName} ${e.textContent.slice(0, 30)} ${Math.round(e.getBoundingClientRect().right)}`).slice(0, 5), page.viewportSize()!.width)

async function open(page: Page, query = '') {
  await page.goto(`/habits${query}`)
  await expect(card(page)).toBeVisible()
}
/** The season file with something else in it. The other files stay as they are. */
const season = (page: Page, make: (s: Files['season']) => Files['season']) =>
  page.route('**/assets/habits-*.json', (r) => {
    const raw = files().season
    delete raw.lastMatch // The replacement habits have their own ids.
    return r.fulfill({ json: make(raw) })
  })

test('there are views to open, and every kind of answer is among them', () => {
  expect(views.length).toBeGreaterThan(2000)
  expect(new Set(views.map((v) => expected(v).kind))).toEqual(new Set(['habit', 'stand', 'weapon', 'never', 'few', 'none', 'unrecorded', 'unsearched', 'spread']))
})

for (const team of new Set(views.map((v) => look(v).team))) {
  test(`every filter combination of ${team} gives a full page`, async ({ page, browserName }) => {
    test.setTimeout(180_000)
    const mine = views.filter(v => look(v).team === team).flatMap(view => {
      const want = expected(view)
      if (!want.note || !want.laterOpen) return [want]
      const closed = new URLSearchParams(view)
      closed.delete('later')
      closed.delete('on')
      return [expected(String(closed)), want]
    })
    // WebKit allows 100 history changes in ten seconds per document.
    const batch = browserName === 'webkit' ? 90 : mine.length
    let total = 0
    for (let i = 0; i < mine.length; i += batch) {
      await open(page)
      const out = await page.evaluate(async ([list, junk, width]) => {
        const wrong: string[] = []
        let opened = 0
        const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)]
        for (const want of list) {
          const say = (what: string) => { if (wrong.length < 20) wrong.push(`${want.view}: ${what}`) }
          history.pushState(null, '', `/habits?${want.view}`)
          dispatchEvent(new PopStateEvent('popstate'))
          const until = performance.now() + 3000
          const at = () => document.querySelector<HTMLElement>('[data-seen]')
          while (at()?.dataset.view !== want.view && performance.now() < until) await new Promise((r) => setTimeout(r))
          if (at()?.dataset.view !== want.view) { say('did not open'); continue }
          opened++
          const main = document.querySelector('main')!
          if (want.note && !!main.querySelector(`section[aria-label="For ${want.note}"]`) !== want.noteShown) say('old note shown at the wrong time')
          if (new RegExp(junk).test(main.textContent)) say('shows junk')
          if (at()!.dataset.seen !== want.kind) say(`shows ${at()!.dataset.seen}, not ${want.kind}`)
          if (!document.querySelector('.hb-who')?.textContent.trim()) say('says nothing')
          if (document.querySelector<HTMLElement>('[data-early]')?.dataset.early !== (want.early ?? undefined)) say('first count differs')
          if (document.querySelector<HTMLElement>('[data-later]')?.dataset.later !== (want.later ?? undefined)) say('later count differs')
          const floor = document.querySelector('.hb-side .hb-map')
          const numbers = [...(floor?.querySelectorAll<SVGElement>('[data-count]') ?? [])].map((e) => Number(e.dataset.count))
          const drawn = [...(floor?.querySelectorAll('text') ?? [])].filter((e) => e.textContent.trim())
          if (!floor?.querySelector('svg') || !drawn.length || floor.clientHeight < 150) say('empty map')
          if (want.kind === 'weapon' && !numbers.some((n) => n > 0)) say('no numbers on the map')
          if (want.kind === 'habit') {
            if (Number(floor?.querySelector<SVGElement>('[data-ring]')?.dataset.ring) !== want.ring) say('the ring has another number')
            if (numbers.reduce((s, n) => s + n, 0) !== want.others) say(`the map adds up to ${numbers}, not ${want.others}`)
            for (const [part, count] of [['early', want.early], ['later', want.later]] as const) {
              const boxes = all(`[data-match^="${part}"] .hb-box`)
              if (count && `${boxes.filter((b) => b.dataset.hit === 'true').length}/${boxes.length}` !== count) say(`${part} boxes differ from ${count}`)
            }
          }
          for (const e of main.querySelectorAll('*')) {
            if (e.getClientRects().length && !e.closest('.hb-table') && e.getBoundingClientRect().right > width + 0.5) { say(`${e.tagName} sticks out`); break }
          }
        }
        return { opened, wrong }
      }, [mine.slice(i, i + batch), JUNK.source, page.viewportSize()!.width] as const)
      expect(out.wrong).toEqual([])
      total += out.opened
    }
    expect(total).toBe(mine.length)
    expect(total).toBeGreaterThan(50)
  })
}

test('it opens filled in, with filters, sentence, count and main button on the first screen', async ({ page }, info) => {
  await open(page)
  const words = page.locator('.hb-words')
  await expect(words).toContainText('The Geese set the alarm box from near the corner.')
  await expect(words).toContainText('30 of 50')
  await expect(words).toContainText('Jan 10 to Apr 10, 2030, 4 matches')
  await expect(page.locator('.hb-facts')).toContainText('Other teams: 20 of 400 rounds')
  await expect(page.getByText('Made-up season').filter({ visible: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'More filters' })).toBeInViewport({ ratio: 1 })
  if (page.viewportSize()!.width >= 768) for (const name of ['Opponent', 'Map', 'Side', 'Ability']) {
    await expect(page.getByRole('form', { name: 'Filters' }).getByLabel(name)).toBeInViewport({ ratio: 1 })
  }
  await expect(words.getByRole('heading')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('link', { name: 'Practise this' })).toBeInViewport({ ratio: 1 })
  if (info.project.name === 'laptop') await expect(page.locator('.hb-side .hb-map')).toBeInViewport({ ratio: 1 })
})

test('the second row of filters does not push the map or the button off a laptop screen', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'On a phone the filters are above the map.')
  await open(page)
  await page.getByRole('button', { name: 'More filters' }).click()
  await expect(page.getByLabel('Line-up')).toBeVisible()
  await expect(page.locator('.hb-side .hb-map')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('link', { name: 'Practise this' })).toBeInViewport({ ratio: 1 })
})

test('filters go into the link, and the link opens the same view', async ({ page, context }) => {
  await open(page)
  const filters = page.getByRole('form', { name: 'Filters' })
  await page.getByRole('button', { name: 'More filters' }).click()
  await filters.getByLabel('Opponent').selectOption('Teapots')
  await expect(filters.getByLabel('Map')).toHaveValue('courtyard')
  await filters.getByLabel('Patch').selectOption('0.2')
  await filters.getByLabel('Round time').selectOption('buy')
  await expect(page).toHaveURL(/team=Teapots.*patch=0\.2.*when=buy/)
  await expect(page.locator('.hb-facts')).toContainText('Only patch 0.2, before the round starts.')
  const other = await context.newPage()
  await other.goto(page.url())
  await expect(card(other)).toBeVisible()
  await expect(other.getByRole('form', { name: 'Filters' }).getByLabel('Patch')).toBeVisible()
  expect(await other.locator('.hb-words').innerText()).toBe(await page.locator('.hb-words').innerText())
})

test('two picks before the page can draw again are both kept', async ({ page }) => {
  await open(page, '?team=Teapots&map=courtyard&side=defence&ability=turret')
  await page.getByRole('button', { name: 'More filters' }).click()
  await page.getByRole('form', { name: 'Filters' }).evaluate((form) => {
    for (const [name, value] of [['Patch (game version)', '0.2'], ['Round time', 'buy']]) {
      const label = [...form.querySelectorAll('label')].find((l) => l.textContent === name)!
      const select = document.getElementById(label.htmlFor) as HTMLSelectElement
      select.value = value!
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await expect(page).toHaveURL(/patch=0\.2.*when=buy/)
})

test('the later matches stay shut until a press, then the old number is struck out', async ({ page }, info) => {
  await open(page, DEAD)
  await expect(page.locator('[data-later], [data-match^="later"], [data-state]')).toHaveCount(0)
  await expect(card(page)).not.toContainText('Mostly gone')
  await expect(page.locator('main')).not.toContainText(/\b0 of 12\b/)
  const before = (await card(page).boundingBox())!
  await page.locator('.hb-words').getByRole('button', { name: 'Open the later match' }).click()
  await expect(page.locator('[data-early] s')).toHaveText('29 of 48')
  await expect(page.locator('[data-later]')).toContainText('0 of 12')
  await expect(page.locator('[data-later]')).toBeFocused()
  await expect(page.locator('[data-state]')).toHaveText('Mostly gone. The old number no longer holds.')
  if (info.project.name === 'laptop') expect((await card(page).boundingBox())!.height - before.height, 'the card grows by one line at most').toBeLessThanOrEqual(25)
  // One map for each part, never both at once.
  await expect(page.locator('.hb-side [data-ring]')).toHaveAttribute('data-ring', '29')
  await page.getByRole('button', { name: 'Later match', exact: true }).click()
  await expect(page.locator('.hb-side [data-ring]')).toHaveAttribute('data-ring', '0')
  await page.goBack()
  await expect(page.locator('[data-later]')).toHaveCount(0)
  await page.locator('main').getByRole('button', { name: 'Open the later match' }).last().click()
  await expect(page.getByRole('heading', { name: 'Later match: 0 of 12 rounds' })).toBeFocused()
})

test('still there, not clear and mostly gone each have their own words', async ({ page }) => {
  const said = new Set<string>()
  for (const [query, struck] of [[ALIVE, 0], [UNCLEAR, 0], [DEAD, 1]] as const) {
    await open(page, `${query}&later=1`)
    said.add(await page.locator('[data-state]').innerText())
    await expect(page.locator('[data-early] s')).toHaveCount(struck)
  }
  expect(said.size).toBe(3)
})

test('dates and patches stay beside each count when the later matches drop out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, ALIVE)
  await page.locator('.hb-words').getByRole('button', { name: /Open the later/ }).press('Enter')
  const early = page.locator('[data-early]')
  const later = page.locator('[data-later]')
  await expect(later).toBeFocused()
  await expect(early).toContainText('2 patches, 0.1 to 0.2')
  await expect(later).toContainText('May 10 to Jun 10, 2030, 2 matches. Made-up Cup. Patch 0.2')
  await page.keyboard.press('Shift')
  await page.getByRole('button', { name: 'Later 2 matches' }).press('Space')
  await enter(page.getByRole('button', { name: 'More filters' }))
  await page.getByRole('combobox', { name: 'Patch (game version)' }).selectOption('0.1')
  await expect(early).toContainText('Jan 10 to Feb 10, 2030, 2 matches. Made-up Cup. Patch 0.1')
  await expect(later).toHaveText('No later rounds fit these filters.')
  await expect(page.locator('.hb-side [data-ring]')).toHaveAttribute('data-ring', '14')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    expect(await tooWide(page)).toEqual([])
    expect(await page.locator('[data-seen] button').evaluateAll(nodes =>
      nodes.filter(n => n.getClientRects().length).every(n => n.getBoundingClientRect().height >= 48))).toBe(true)
  }
})

test('with extra filters on, nothing is struck out', async ({ page }) => {
  await open(page, `${DEAD}&patch=0.1&later=1`)
  await expect(page.locator('[data-early] s, [data-state]')).toHaveCount(0)
  await expect(page.locator('.hb-facts')).toContainText('In all first rounds: 29 of 48 rounds, Mar 1 to Mar 4, 2031, 4 matches.')
})

test('a box opens to its date, opponent, map and round number', async ({ page }) => {
  await open(page, DEAD)
  const box = page.locator('.hb-box').first()
  await box.click()
  const line = page.locator('.hb-open')
  await expect(line).toHaveCount(1)
  await expect(line).toContainText(/Round \d+, Courtyard, against \w+, Mar 1, 2031/)
  await expect(line).toContainText(/Made-up Cup, patch 0\.1/)
  await box.click()
  await expect(line).toHaveCount(0)
})

test('the arrow keys walk along the rounds', async ({ page }) => {
  await open(page, DEAD)
  const row = page.locator('[data-match]').first().locator('.hb-box')
  await row.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(row.nth(1)).toBeFocused()
  await page.keyboard.press('End')
  await expect(row.last()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.hb-open')).toBeVisible()
})

test('a round leaves out what the data does not have', async ({ page }) => {
  await season(page, (s) => ({ ...s, habits: [habit([[8, 12], [9, 12]], [[6, 12]])].map((h) => ({
    ...h, boxes: h.boxes.map((b) => ({ ...b, date: null, opponent: null, roundNumber: null, stood: null, event: '', weapon: null, window: null, comp: [] })),
    early: { ...h.early, from: '', to: '' }, later: { ...h.later, from: '', to: '' },
  })) }))
  await open(page, FAKE)
  await page.locator('.hb-box').first().click()
  await expect(page.locator('.hb-open')).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/null|Invalid|Against ,|against ,|, ,|\. \./)
  await page.getByRole('button', { name: 'Show as a table' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(24)
})

for (const [why, say] of [
  ['never', /^We never saw this in \d+ rounds\.$/], ['few', /^Too few rounds to say\.$/], ['none', /^We have no rounds like that\.$/],
  ['unrecorded', /^We found no uses of this ability in the season\.$/], ['spread', /^No spot passed the habit test\.$/],
  ['unsearched', /^No standing spot count is available\.$/],
] as const) {
  test(`nothing to show (${why}) has its own sentence and a way out`, async ({ page }) => {
    const view = first(why)
    await open(page, `?${view}`)
    const weapon = ['Odin', 'Operator'].includes(look(view).ability!)
    await expect(page.locator('[data-empty]')).toHaveText(weapon && why === 'few' ? 'We have no count for this weapon.' : say)
    const below = page.locator('.hb-below')
    const note = below.locator('section').first()
    const check = page.getByRole('region', { name: 'Check an old note' })
    await expect(note).toBeVisible()
    await expect(check).toBeVisible()
    for (const width of [320, 390, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 768 })
      for (const size of ['100%', '200%']) {
        await page.evaluate(size => { document.documentElement.style.fontSize = size }, size)
        const box = (await note.boundingBox())!
        expect(box.x).toBeCloseTo((await below.boundingBox())!.x)
        const other = (await check.boundingBox())!
        // On a wide screen the parts stand side by side, two in a row.
        expect(other.y > box.y || (width >= 1024 && other.x > box.x)).toBe(true)
        await expect.poll(() => tooWide(page)).toEqual([])
      }
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = '' })
    await page.locator('.hb-words').getByRole('button', { name: /^(Switch to |Show the strongest habit|Clear )/ }).click()
    await expect(card(page)).toHaveAttribute('data-seen', 'habit')
  })
}

test('the table holds the same rounds as the boxes', async ({ page }) => {
  await open(page, `${DEAD}&later=1`)
  const [all, yes] = [await page.locator('.hb-box').count(), await page.locator('.hb-box[data-hit="true"]').count()]
  expect([all, yes]).toEqual([60, 29])
  await page.getByRole('button', { name: 'Show as a table' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(all)
  await expect(page.locator('tbody tr', { has: page.locator('b', { hasText: 'Yes' }) })).toHaveCount(yes)
  await expect(page.locator('caption')).toContainText('First matches: 29 of 48 rounds. Mar 1 to Mar 4, 2031, 4 matches. Made-up Cup. 2 patches, 0.1 to 0.2.')
  await expect(page.locator('caption')).toContainText('Later matches: 0 of 12 rounds. Mar 5, 2031, 1 match. Made-up Cup. Patch 0.2.')
})

test('the Operator and the Odin say how often, how kept and who, without a name', async ({ page }) => {
  for (const gun of ['Operator', 'Odin']) {
    await open(page, `?${views.find((v) => look(v).ability === gun && expected(v).kind === 'weapon')}`)
    await expect(page.locator('.hb-who')).toContainText(`held the ${gun}`)
    const facts = page.locator('.hb-facts')
    await expect(facts).toContainText(new RegExp(`We counted one ${gun} holder per round. One player held it in \\d+ of \\d+ rounds`))
    await expect(facts).toContainText(/Kept from the round before in \d+\. New that round in \d+/)
    await expect(facts).toContainText(/Moved more than 5 metres in \d+ of \d+ rounds/)
    await expect(page.getByRole('region', { name: 'The same as a table' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'The counts' })).toContainText('Only totals are available for this weapon.')
  }
})

test('answers say how many teams used them, and never that they win', async ({ page }) => {
  await open(page, DEAD)
  const part = page.getByRole('region', { name: 'What attackers used nearby' })
  await page.locator('#hb-answers').click()
  await expect(part).toContainText(/Mar 1 to Mar 5, 2031, 8 matches.*All attacking teams in rounds with this setup\. \d+ of \d+ rounds with \w+\.( \d+ teams counted\.)? Used by \d+ teams\./)
  await expect(part).not.toContainText(/\bwins?\b|\bwon\b|\bbeats?\b/i)
  await open(page, '?habit=anchors-courtyard-defence-nanoswarm')
  await page.locator('#hb-answers').click()
  await expect(part).toContainText('No nearby uses met the count rule.')
})

test('an old note is checked here, and what she types goes nowhere', async ({ page }) => {
  await open(page)
  const sent: string[] = []
  page.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`))
  await page.locator('#hb-old').click()
  const form = page.getByRole('form', { name: 'Check an old note' })
  await form.getByRole('textbox').fill('quackword')
  for (const [team, map, ability, say] of [
    ['Teapots', 'courtyard', 'turret', 'Still true.'], ['Kettles', 'rooftops', 'alarmbot', 'Not clear.'],
    ['Lanterns', 'courtyard', 'trapwire', 'Mostly gone.'], ['Acorns', 'courtyard', 'trapwire', 'No count.'],
  ]) {
    await form.getByLabel('Opponent').selectOption(team!)
    await form.getByLabel('Map').selectOption(map!)
    await form.getByLabel('Side', { exact: true }).selectOption('defence')
    await form.getByLabel('Ability').selectOption(ability!)
    await form.getByRole('button', { name: 'Check this note' }).click()
    await expect(form.locator('[data-note]')).toContainText(say!)
    if (team === 'Lanterns') await expect(form.locator('[data-note]')).toContainText('Your notes on Lanterns are out of date.')
  }
  await form.getByLabel('Opponent').selectOption('Lanterns')
  await form.getByRole('button', { name: 'Show it on the map' }).click()
  await expect(page.locator('.hb-who')).toContainText('Lanterns set the trapwire')
  expect(sent.filter((s) => s.includes('quackword'))).toEqual([])
  const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href, document.cookie]))
  expect(kept).not.toContain('quackword')
})

test('a listed note names the team without claiming to have their notes', async ({ page }) => {
  await open(page)
  const slot = page.getByRole('region', { name: 'For Teapots about Lanterns' })
  await expect(slot.getByText('For Teapots', { exact: true })).toBeVisible()
  await expect(slot).toContainText('An old note on Lanterns would be out of date: 29 of 48 rounds, then 0 of 12.')
  await expect(slot).not.toContainText('Your notes')
  await expect(slot).toContainText('Mar 1 to Mar 4, 2031, 4 matches. Made-up Cup. 2 patches, 0.1 to 0.2. Last seen Mar 4, 2031. Then Mar 5, 2031, 1 match. Made-up Cup. Patch 0.2. Not seen in later matches.')
  await expect(slot).toContainText('Made up')
  await slot.getByRole('button', { name: 'Show it on the map' }).click()
  await expect(page.locator('[data-early] s')).toHaveText('29 of 48')
  await expect(page.locator('.hb-who')).toBeInViewport({ ratio: 1 })
})

test('practise is there only when there is a round to practise', async ({ page }) => {
  await open(page, DEAD)
  await expect(page.getByRole('link', { name: 'Practise this' })).toHaveCount(0)
  await open(page, ALIVE)
  const link = page.getByRole('link', { name: 'Practise this' })
  await expect(link).toHaveAttribute('href', '/?habit=geese-pondside-alarm')
  await link.click()
  // The first page takes the habit out of the address at once, so look at what it opened.
  await expect(page.locator('form.start-in').getByLabel('Opponent')).toHaveValue('geese-pondside-alarm')
})

test('how this was counted opens beside the page and closes again', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'How this was counted' }).click()
  const sheet = page.getByRole('dialog', { name: 'How this was counted' })
  await expect(sheet).toContainText('within 3 metres')
  await expect(sheet.getByRole('button', { name: 'Close' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('button', { name: 'How this was counted' })).toBeFocused()
})

const NAMES = { long: 'The Extraordinarily Long Named Wanderers of Upper Riverbank', 'one long word': 'Quackquackquackquackquackquackquackquack', short: 'X', Korean: '한국 오리 대표팀' }
for (const [name, team] of Object.entries(NAMES)) {
  test(`a ${name} team name fits`, async ({ page }) => {
    await season(page, (s) => ({ ...s, habits: [habit([[8, 12], [9, 12], [7, 12]], [[6, 12]], { team })] }))
    await open(page, `${FAKE}&later=1`)
    await expect(page.locator('.hb-who')).toHaveText(`${team} set the turret from near Long hedge.`)
  })
}

const many = Array.from({ length: 60 }, (_, i): [number, number] => [i % 3 ? 14 : 20, i < 24 ? 22 : 21])
for (const [name, early, later, says] of [
  ['no rounds', [], [], 'We have no rounds like that.'],
  ['one round', [[1, 1]], [[1, 1]], '1 of 1'],
  ['no later rounds', [[20, 40]], [], 'No later matches yet.'],
  ['1,284 rounds', many, [[1284, 1284]], '960 of 1,284'],
] as [string, [number, number][], [number, number][], string][]) {
  test(`${name} still makes a whole page`, async ({ page }) => {
    await season(page, (s) => ({ ...s, habits: [habit(early, later)] }))
    await open(page, `${FAKE}&later=1`)
    await expect(page.locator('.hb-words')).toContainText(says)
    if (early !== many) return
    await expect(page.locator('[data-match^="early"]')).toHaveCount(6)
    await page.locator('.hb-matches > summary').first().click()
    await page.getByRole('button', { name: 'Show all 60 matches' }).click()
    await expect(page.locator('[data-match^="early"] .hb-box')).toHaveCount(1284)
  })
}

test('the habit card says its counts are counted and its map is drawn, and never mixes made-up files with others', async ({ page }) => {
  await open(page, FAKE)
  await expect(page.locator('.hb-words .source-tag')).toHaveText('Counted in made-up rounds')
  await expect(page.locator('.hb-facts .source-tag')).toHaveText('Counted in made-up rounds')
  await expect(page.locator('.hb-side .source-tag')).toHaveText('Drawn by us')
  await season(page, (s) => ({ ...s, madeUp: false }))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('The season files do not match.')
  await expect(page.locator('main')).not.toContainText(/\d+ of \d+/)
})

test('many habits come in one list, the surest first', async ({ page }) => {
  await season(page, (s) => ({ ...s, habits: Array.from({ length: 40 }, (_, i) => habit([[8, 12]], [[6, 12]], { id: `h${i}`, team: `Team ${i}`, range: [i / 100, 0.9] })) }))
  await open(page)
  await page.locator('summary', { hasText: 'All habits' }).click()
  const list = page.locator('.hb-fold .hb-all li')
  await expect(list).toHaveCount(8)
  await page.getByRole('button', { name: /Show all \d+ habits/ }).click()
  expect(await list.count()).toBeGreaterThanOrEqual(40)
  const mine = (await list.locator('b').allTextContents()).filter((t) => t.startsWith('Team'))
  expect(mine).toEqual(Array.from({ length: 40 }, (_, i) => `Team ${39 - i}, turret`))
  // The order is by the low end of the estimate, so each row shows it.
  await expect(list.filter({ hasText: 'Team 39,' })).toContainText('Our estimate: 39% to 90% of rounds.')
})

test('a count that differs from its own rounds is never shown', async ({ page }) => {
  await season(page, (s) => ({ ...s, habits: s.habits.map((h, i) => (i ? h : { ...h, early: { ...h.early, hits: h.early.hits + 1 } })) }))
  await page.goto('/habits')
  await expect(page.getByRole('alert')).toContainText('do not match its rounds')
  await expect(page.locator('main')).not.toContainText(/\d+ of \d+/)
})

test('when the counts do not load, it says so and trying again works', async ({ page }) => {
  allowed = /500/
  let broken = true
  await page.route('**/assets/habits-*.json', (r) => (broken ? r.fulfill({ status: 500, body: '' }) : r.continue()))
  await page.goto('/habits')
  await expect(page.getByRole('alert')).toContainText('The counts did not load.')
  broken = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(card(page)).toHaveAttribute('data-seen', 'habit')
})

// A web page can come back in place of the counts. Nobody should read what the browser says about that.
for (const body of ['<!doctype html><title>Busy</title>', '{"habits": [']) {
  test(`counts nobody can read are told in plain words: ${body.slice(0, 9)}`, async ({ page }) => {
    let broken = true
    await page.route('**/assets/habits-*.json', (r) => (broken ? r.fulfill({ status: 200, contentType: 'application/json', body }) : r.continue()))
    await page.goto('/habits')
    await expect(page.getByRole('alert')).toHaveText('The counts did not load.We could not read them. Try again, or come back in a minute.Try again')
    broken = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(card(page)).toHaveAttribute('data-seen', 'habit')
  })
}

test('offline it says so, and comes back by itself', async ({ page, context }) => {
  allowed = /ERR_INTERNET_DISCONNECTED|ERR_FAILED|WebKit encountered an internal error|downloadable font: download failed .*status=2152398864/
  let cut = true
  await page.route('**/assets/habits-*.json', async (r) => { if (!cut) return r.continue(); await context.setOffline(true); await r.abort() })
  await page.goto('/habits')
  await expect(page.getByRole('alert')).toContainText('You are offline.')
  cut = false
  await context.setOffline(false)
  await expect(card(page)).toHaveAttribute('data-seen', 'habit')
})

test('while it waits the page keeps its size, and a slow connection gets a sentence', async ({ page }, info) => {
  let go = () => {}
  const held = new Promise<void>((r) => { go = r })
  await page.route('**/assets/habits-*.json', async (r) => { await held; await r.continue() })
  await page.goto('/habits')
  await expect(page.getByRole('heading', { name: 'Getting the counts' })).toBeVisible()
  const map = await page.locator('.hb-map').boundingBox()
  const pick = await page.locator('.hb-pick').nth(3).boundingBox()
  await expect(page.getByText('Your connection is slow. We are still trying.')).toBeVisible({ timeout: 8000 })
  go()
  await expect(card(page)).toBeVisible()
  expect(await page.locator('.hb-side .hb-map').boundingBox()).toMatchObject({ width: map!.width, height: map!.height, ...(info.project.name === 'laptop' && { x: map!.x, y: map!.y }) })
  expect(await page.locator('.hb-filters .hb-pick').nth(3).boundingBox()).toEqual(pick)
})

test('everything to press is 48 px high, and no word is smaller than 14 px', async ({ page }) => {
  for (const view of [`${DEAD}&later=1&patch=0.1`, ALIVE, `${UNCLEAR}&later=1&table=1`, `?${first('weapon')}`, `?${first('spread')}`]) {
    await open(page, view)
    const small = await page.evaluate(() => {
      const shown = (e: Element) => e.getClientRects().length > 0 && !e.closest('.sr-only')
      const low = [...document.querySelectorAll('main button, main select, main a, main textarea')].filter((e) => shown(e) && e.getBoundingClientRect().height < 47.5)
      const tiny = [...document.querySelectorAll('main *')].filter((e) => {
        if (!shown(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) return false
        const svg = e instanceof SVGGraphicsElement ? e.getScreenCTM()!.a : 1
        return parseFloat(getComputedStyle(e).fontSize) * svg < 13.9
      })
      return [...low, ...tiny].map((e) => `${e.tagName} ${e.textContent!.slice(0, 30)}`)
    })
    expect(small, view).toEqual([])
  }
})

test('with reduced motion the line through the old number is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, DEAD)
  await page.locator('.hb-words').getByRole('button', { name: 'Open the later match' }).click()
  await expect(page.locator('[data-early] s')).toBeVisible({ timeout: 300 })
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0)
})

test('empty filters keep old notes closed until later matches open', async ({ page }) => {
  for (const note of data.oldNotes) {
    for (const filters of ['when=after', 'patch=missing', 'weapon=missing', 'comp=missing']) {
      const query = '?habit=' + note.habitId + '&' + filters
      await open(page, query)
      const section = page.getByRole('region', { name: 'For ' + note.keptBy + ' about ' + data.habits.find(h => h.id === note.habitId)!.team })
      await expect(section).toHaveCount(0)
      await open(page, query + '&later=1')
      await expect(section).toBeVisible()
    }
  }
})

test('only changed labels explain the recount', async ({ page }) => {
  for (const h of data.habits) {
    await open(page, '?habit=' + h.id + '&later=1')
    const label = page.locator('[data-state]')
    await expect(label).toBeVisible()
    const line = 'The answer changes if "Later" starts one match earlier.'
    const earlier = data.recounts?.earlier[h.id]
    if (earlier && earlier !== h.state) await expect(page.locator('[data-state] + p')).toHaveText(line)
    else await expect(card(page)).not.toContainText(line)
  }
})

test('later boxes count even without first rounds', async ({ page }) => {
  const comp = 'Baker,Fixer,Fogger,Runner,Scout'
  const boxes = files().pond.habits.find(h => h.id === 'geese-pondside-alarm')!.boxes
    .filter(b => b.patch === '0.2' && [...b.comp].sort().join(',') === comp)
  expect(boxes.every(b => b.part === 'later')).toBe(true)
  expect([boxes.filter(b => b.hit).length, boxes.length]).toEqual([4, 10])
  await open(page, ALIVE + '&patch=0.2&comp=' + encodeURIComponent(comp) + '&later=1')
  await expect(card(page)).toContainText('No first rounds fit these filters.')
  await expect(page.locator('[data-later]')).toHaveAttribute('data-later', '4/10')
  await expect(card(page).locator('[data-ring]')).toHaveAttribute('data-ring', '4')
  await expect(page.locator('[data-match^="later"] .hb-box')).toHaveCount(10)
  await expect(page.locator('[data-match^="later"] [data-hit="true"]')).toHaveCount(4)
})

test('see it yourself opens a round by keyboard and returns to its line', async ({ page }, info) => {
  if (info.project.name === 'small-phone') await page.setViewportSize({ width: 320, height: 640 })
  if (info.project.name === 'tablet') await page.setViewportSize({ width: 768, height: 1024 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await season(page, (s) => ({ ...s, habits: [habit([[2, 3], [2, 3], [2, 3]], [[2, 3]])] }))
  await open(page, FAKE)
  const examples = page.getByRole('region', { name: 'See it yourself' })
  const lines = examples.getByRole('button')
  await expect(lines).toHaveText([
    'Mar 3, 2031, Mugs, Courtyard, Round 2',
    'Mar 2, 2031, Mugs, Courtyard, Round 2',
    'Mar 1, 2031, Mugs, Courtyard, Round 2',
    'Mar 3, 2031, Mugs, Courtyard, Round 3',
  ])
  const first = lines.first()
  expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(48)
  await first.focus()
  await page.keyboard.press('Enter')
  await expect(first).toHaveAttribute('aria-expanded', 'true')
  await expect(examples.locator('.hb-open')).toContainText('Made-up Cup, patch 0.1')
  await page.keyboard.press('Escape')
  await expect(examples.locator('.hb-open')).toHaveCount(0)
  await expect(first).toBeFocused()
  await page.keyboard.press(TAB)
  await expect(lines.nth(1)).toBeFocused()
})

test('same-count: answers label the full first matches beside a filtered map', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'More filters' }).press('Enter')
  await page.getByRole('combobox', { name: 'Patch (game version)' }).selectOption('0.1')
  await expect(card(page).locator('[data-ring="14"]')).toBeVisible()
  await expect(card(page).locator('[data-early]')).toHaveAttribute('data-early', '14/25')
  const answers = page.getByRole('region', { name: 'What attackers used nearby' })
  await page.locator('#hb-answers').click()
  await expect(answers.locator('[data-ring="30"]')).toBeVisible()
  await expect(answers).toContainText('All first matches: 30 of 50 rounds, Jan 10 to Apr 10, 2030, 4 matches.')
})

test('same-count: a No box explains an ability used outside the chosen time', async ({ page }) => {
  await open(page, '?when=buy')
  const rounds = page.getByRole('region', { name: 'Every round' })
  const first = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  const index = first.boxes.findIndex(b => b.part === 'early' && b.hit && b.window === 's0to20')
  await expect(rounds.getByRole('button', { name: /Round .* no/ }).first()).toBeVisible()
  const box = rounds.locator('.hb-box').nth(index)
  await expect(box).toHaveAttribute('data-hit', 'false')
  await box.press('Enter')
  await expect(rounds.locator('.hb-open')).toContainText('They did it here at another time, 0 to 20 seconds in.')
  await rounds.getByRole('button', { name: 'Show as a table' }).click()
  await expect(rounds.locator('tbody tr').nth(index).locator('td').nth(2)).toContainText('No')
})

// The page measures its words with a range. One living range for every word once made each press on a habit wait, up to a second on a slow phone.
test('a press on a habit does not leave a range behind for every word', async ({ page }) => {
  await page.addInitScript(() => {
    const make = Document.prototype.createRange
    const count = window as unknown as { ranges: number }
    count.ranges = 0
    Document.prototype.createRange = function () { count.ranges++; return make.call(this) }
  })
  await page.goto('/habits')
  const fold = page.locator('main details.hb-fold', { has: page.locator('.hb-all button') })
  await fold.locator('summary').first().click()
  const more = page.getByRole('button', { name: /^Show all \d+ habits/ })
  if (await more.isVisible()) await more.click()
  const all = page.locator('.hb-all button')
  await expect(all.nth(3)).toBeVisible()
  for (const i of [1, 3]) {
    await all.nth(i).click()
    await expect(all.nth(i)).toHaveAttribute('aria-current', 'true')
  }
  const ranges = () => page.evaluate(() => (window as unknown as { ranges: number }).ranges)
  await expect.poll(ranges, 'the words were measured').toBeGreaterThan(0)
  const words = await page.evaluate(() => document.body.innerText.split(/\s+/).length)
  expect(words).toBeGreaterThan(200)
  expect(await ranges(), 'one for each time the page is measured, not one for each word').toBeLessThan(100)
})

test('a link to a habit we do not have says so, and a new choice clears the line', async ({ page }) => {
  await page.goto('/habits?habit=missing&patch=missing')
  await expect(page.getByText('That link names a habit we do not have.', { exact: true })).toBeVisible()
  const line = page.getByText('That link names a habit we do not have. Here is another one.', { exact: true })
  await page.goto('/habits?habit=not-a-real-one')
  await expect(line).toBeVisible()
  const more = page.getByRole('button', { name: 'More filters' })
  if (!await page.getByRole('form', { name: 'Filters' }).getByLabel('Side').isVisible()) await more.click()
  await page.getByRole('form', { name: 'Filters' }).getByLabel('Side').selectOption({ index: 1 })
  await expect(line).toHaveCount(0)
  await page.goto('/habits')
  await expect(page.locator('.hb-words h1, .hb-words h2').first()).toBeVisible()
  await expect(line).toHaveCount(0)
})
