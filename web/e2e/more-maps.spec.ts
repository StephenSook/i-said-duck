import { expect, test, type Page } from '@playwright/test'
import { soloFiles } from '../src/habits/testing.ts'
import { seasonOf } from '../src/source/season.ts'
import { dates, share } from '../src/ui/words.ts'
import { enter, finish, fits, lock, pick, press, TAB, watch } from './help.ts'

const another = (page: Page) => page.getByRole('button', { name: 'Another team', exact: true })
const draw = 'Draw what you would do'
async function reload(page: Page, button: string) {
  const ready = page.getByRole('button', { name: button, exact: true })
  await expect(ready).toBeVisible()
  await page.reload()
  await expect(ready).toBeVisible()
  await fits(page)
}

for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1366, 768]] as const) {
  test('change the round by keyboard at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const requests: string[] = []
    page.on('request', r => {
      if (/\/assets\/(OtherMaps|courtyard|rooftops|habits)-/.test(r.url())) requests.push(r.url())
    })
    await page.goto('/')
    const row = page.getByRole('group', { name: 'Round filters' })
    const map = row.getByLabel('Map', { exact: true })
    await expect(row).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    if (width === 360 || width === 390) await expect(page.locator('.main-button')).toBeInViewport({ ratio: 1 })
    if (width < 640) {
      await enter(row.getByRole('button', { name: 'Change the round' }))
      await page.keyboard.press(TAB)
    } else await map.focus()
    await expect(map).toBeFocused()
    for (const name of ['Map', 'Side', 'Ability', 'Opponent']) {
      const field = row.getByLabel(name, { exact: true })
      await expect(field).toBeVisible()
      expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    }
    await fits(page)
    expect(requests).toEqual([])
    await map.press('r')
    await expect(row.getByRole('status')).toHaveText('Rooftops, Defence, Alarmbot, Kettles')
    await expect(map).toBeFocused()
    expect(requests.some(url => url.includes('/OtherMaps-'))).toBe(true)
    for (const field of await row.getByRole('combobox').all()) await expect(field).toHaveValue('kettles-rooftops-defence-alarmbot')
    await expect(page.getByLabel('Way in')).toBeVisible()
    await fits(page)
    await press(page, draw)
    await expect(page).toHaveURL(/round=roof-1/)
  })
}

test('a season supplies its own choices and a draft stays across maps and reload', async ({ page }) => {
  const season = seasonOf(soloFiles(true))
  await page.addInitScript(data => { window.duckSeason = { address: '/solo/two/', season: data } }, season)
  await page.goto('/')
  await press(page, 'Use my words')
  const words = 'Meet at the gate.'
  await page.locator('textarea').fill(words)
  const opponent = page.getByLabel('Opponent', { exact: true })
  await expect(opponent.locator('option')).toHaveText(['The Geese', 'The Swans', 'Kettles'])
  await opponent.focus()
  await opponent.selectOption({ label: 'Kettles' })
  await expect(page.locator('.note')).toContainText('Kettles')
  await expect(opponent).toBeFocused()
  await expect(page.locator('textarea')).toHaveValue(words)
  await page.reload()
  await expect(page.locator('textarea')).toHaveValue(words)
  await opponent.selectOption({ label: 'The Geese' })
  await expect(page.locator('.note')).toContainText('The Geese')
  await expect(page.locator('textarea')).toHaveValue(words)
})

test('Another team follows the season pick ahead of the old note', async ({ page }) => {
  const files = soloFiles(true)
  files.season.secondHabit = 'kettles-rooftops-defence-alarmbot'
  await page.addInitScript(data => { window.duckSeason = { address: '/solo/two/', season: data } }, seasonOf(files))
  await page.goto('/')
  await press(page, draw)
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await press(page, 'Finish with these words')
  await finish(page)
  await enter(another(page))
  await expect(page.getByLabel('Opponent')).toHaveValue(files.season.secondHabit)
  await expect(page.locator('.note')).toContainText('Kettles')
})

test('one playable habit has no switch', async ({ page }) => {
  const season = seasonOf(soloFiles(false))
  season.content.scenes = season.content.scenes.filter(s => s.habitId === season.content.scenes[0]!.habitId)
  await page.addInitScript(data => { window.duckSeason = { address: '/solo/old/', season: data } }, season)
  await page.goto('/')
  await press(page, draw)
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await press(page, 'Finish with these words')
  await finish(page)
  await expect(page.locator('.print')).toBeVisible()
  await expect(page.getByRole('button', { name: /another team|first team/i })).toHaveCount(0)
})

for (const bundled of [true, false]) test('all solo practices, reload and share ' + (bundled ? 'bundled' : 'from files'), async ({ page, context }) => {
  const faults = watch(page)
  const season = seasonOf(soloFiles(true))
  if (!bundled) await context.addInitScript(data => { window.duckSeason = { address: '/solo/two/', season: data } }, season)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const [i, example] of season.examples.entries()) for (const habit of example.habits) {
    const scenes = example.scenes.filter(s => s.habitId === habit.id)
    if (!scenes.length) continue
    const count = (part: 'early' | 'later') => share(habit[part]) + ', ' + dates(habit[part])
    await reload(page, draw)
    await expect(page.locator('.note')).toContainText(habit.team)
    await expect(page.locator('.note')).toContainText(count('early'))
    await expect(page.getByLabel('Opponent')).toHaveValue(habit.id)
    await expect(another(page)).toHaveCount(0)
    await press(page, draw)
    for (const round of scenes.slice(0, 2)) {
      for (let seat = 1; seat <= 5; seat++) {
        const title = page.getByRole('heading', { name: 'Seat ' + seat + ' of 5' })
        await expect(title).toBeVisible()
        await page.reload()
        await expect(title).toBeVisible()
        await expect(page.locator('[data-arrow]')).toHaveCount(0)
        expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('round')).toBe(round.scene.id)
        await expect(page.getByLabel(/No drawing/)).not.toContainText(i ? 'Long gate' : 'Chimney')
        if (seat === 1) {
          await fits(page)
          await pick(page, i ? 'Roof hatch' : 'The corner')
        } else await press(page, 'Stay here')
        await enter(lock(page))
      }
      await enter(page.getByRole('button', { name: 'Skip', exact: true }))
      const next = round === scenes[0] ? 'Change the words' : 'Put both side by side'
      await reload(page, next)
      await expect(page.locator('.reveal')).toContainText(count('later'))
      if (habit.state === 'unclear') await expect(page.locator('.reveal')).toContainText('Not clear. They do it less than before, but not rarely.')
      await expect(page.locator('[data-arrow]')).toHaveCount(5)
      if (i && round === scenes[1]) {
        const fresh = await context.newPage()
        await fresh.goto(page.url())
        await expect(fresh.getByText('Seat 1 of 5')).toBeVisible()
        await expect(fresh.locator('main')).toContainText(count('early'))
        await expect(fresh.getByLabel(/No drawing/)).toContainText('Roof hatch')
        await expect(fresh.locator('[data-arrow]')).toHaveCount(0)
        await fresh.close()
      }
      await press(page, next)
      if (round === scenes[0]) {
        await reload(page, 'Try it on a similar round')
        await press(page, 'Try it on a similar round')
      }
    }
    // When the drawings did the job, the button offers the last line instead.
    const end = await page.getByRole('button', { name: 'Write the last line' }).count() ? 'Write the last line' : 'Finish with these words'
    await reload(page, end)
    await press(page, end)
    await reload(page, 'Make the card')
    await finish(page)
    await reload(page, 'Another team')
    await expect(page.locator('.print')).toContainText(share(habit.early))
    await expect(page.locator('.print')).not.toContainText(share(season.examples[1 - i]!.habits[0]!.early))
    if (i) {
      await page.getByText('Sentences tried here', { exact: true }).click()
      await expect(page.locator('.round-row').first()).toContainText(habit.team)
      await expect(page.locator('.round-row')).toHaveCount(2)
      const size = page.viewportSize()!
      for (const width of [320, 768]) {
        await page.setViewportSize({ ...size, width })
        await fits(page)
      }
      await page.setViewportSize(size)
    }
    await enter(another(page))
    await expect(page.getByRole('button', { name: draw })).toBeVisible()
    await page.goBack()
    await expect(page.locator('.print')).toContainText(share(habit.early))
    await page.goForward()
  }
  await expect(page.locator('.note')).toContainText('The Geese')
  expect(faults).toEqual([])
})

test('the round tag never covers the spot, its count or a player', async ({ page }) => {
  for (const { habits: [habit], world } of seasonOf(soloFiles(true)).examples) for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(`/?habit=${habit!.id}`)
    const opening = page.locator('[data-opening="still"]')
    await expect(opening).toBeVisible()
    const covered = await opening.evaluate(el => {
      const a = el.querySelector('.map-tag')!.getBoundingClientRect()
      return [...el.querySelectorAll('[data-spot], [data-dot]')].filter(m => {
        const b = m.getBoundingClientRect()
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      }).map(m => m.textContent)
    })
    expect(covered, `${world.name} at ${width}`).toEqual([])
  }
})

for (const [hits, rounds, words] of [
  [3, 9, 'Too few rounds to say'],
  [5, 10, 'They still do it often, but less than twice as often as other teams.'],
] as const) test('unclear with ' + rounds + ' later rounds', async ({ page }) => {
  const season = seasonOf(soloFiles(true))
  const h = season.examples[0]!.habits[0]!
  h.state = 'unclear'
  Object.assign(h.later, { hits, rounds })
  Object.assign(h.others, { hits: 3, rounds: 10 })
  await page.addInitScript(data => { window.duckSeason = { address: '/solo/practice/', season: data } }, season)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await press(page, draw)
  await press(page, 'Stay here')
  await lock(page).click()
  await press(page, 'Show it with 1 of 5')
  await expect(page.locator('.reveal')).toContainText(words)
  await expect(page.locator('.reveal')).toContainText(share(h.later) + ', ' + dates(h.later))
})

test('another team visits the gone habit first, then the rest, with a link to each count', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const choices = seasonOf(soloFiles(true)).examples.flatMap(e => e.habits.filter(h => e.scenes.some(s => s.habitId === h.id)))
  for (const state of ['alive', 'dead', 'unclear']) {
    const h = choices.find(h => h.state === state)!
    await expect(page.locator('.note')).toContainText(h.team)
    await press(page, draw)
    await press(page, 'Stay here')
    await lock(page).click()
    await press(page, 'Show it with 1 of 5')
    await press(page, 'Finish with these words')
    await finish(page)
    const link = page.getByRole('link', { name: 'See this habit on the map' })
    await expect(link).toHaveAttribute('href', '/habits?habit=' + h.id + '&later=1')
    if (state === 'dead') {
      await link.click()
      await expect(page.locator('[data-seen=habit]')).toContainText(h.team)
      await page.goBack()
    }
    await enter(another(page))
  }
  await expect(page.locator('.note')).toContainText(choices[0]!.team)
})
