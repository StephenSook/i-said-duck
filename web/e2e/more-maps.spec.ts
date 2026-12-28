import { expect, test, type Page } from '@playwright/test'
import { soloFiles } from '../src/habits/testing.ts'
import { seasonOf } from '../src/source/season.ts'
import { dates, share } from '../src/ui/words.ts'
import { enter, finish, fits, lock, pick, press, watch } from './help.ts'

const another = (page: Page) => page.getByRole('button', { name: 'Another team', exact: true })
const draw = 'Draw what you would do'
async function reload(page: Page, button: string) {
  const ready = page.getByRole('button', { name: button, exact: true })
  await expect(ready).toBeVisible()
  await page.reload()
  await expect(ready).toBeVisible()
  await fits(page)
}

test('one playable map has no switch', async ({ page }) => {
  const season = seasonOf(soloFiles(false))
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

for (const bundled of [true, false]) test('two full solo practices, reload and share ' + (bundled ? 'bundled' : 'from files'), async ({ page, context }) => {
  const faults = watch(page)
  const season = seasonOf(soloFiles(true))
  if (!bundled) await context.addInitScript(data => { window.duckSeason = { address: '/solo/two/', season: data } }, season)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const [i, example] of season.examples.entries()) {
    const habit = example.habits.find(h => h.id === example.scenes[0]!.habitId)!
    const count = (part: 'early' | 'later') => share(habit[part]) + ', ' + dates(habit[part])
    await reload(page, draw)
    await expect(page.locator('.note')).toContainText(habit.team)
    await expect(page.locator('.note')).toContainText(count('early'))
    if (i) await expect(page.getByLabel('Round filters').getByText(habit.team, { exact: true })).toBeVisible()
    else await expect(page.getByLabel('Opponent')).toHaveValue(habit.id)
    await expect(another(page)).toHaveCount(0)
    await press(page, draw)
    for (const round of example.scenes.slice(0, 2)) {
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
      const next = round === example.scenes[0] ? 'Change the words' : 'Put both side by side'
      await reload(page, next)
      await expect(page.locator('.reveal')).toContainText(count('later'))
      await expect(page.locator('[data-arrow]')).toHaveCount(5)
      if (i && round === example.scenes[1]) {
        const fresh = await context.newPage()
        await fresh.goto(page.url())
        await expect(fresh.getByText('Seat 1 of 5')).toBeVisible()
        await expect(fresh.locator('main')).toContainText(count('early'))
        await expect(fresh.getByLabel(/No drawing/)).toContainText('Roof hatch')
        await expect(fresh.locator('[data-arrow]')).toHaveCount(0)
        await fresh.close()
      }
      await press(page, next)
      if (round === example.scenes[0]) {
        await reload(page, 'Try it on a similar round')
        await press(page, 'Try it on a similar round')
      }
    }
    await reload(page, 'Finish with these words')
    await press(page, 'Finish with these words')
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
