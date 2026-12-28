import { expect, test } from '@playwright/test'
import { sample } from '../src/content.ts'
import { FIRST_WORDS } from '../src/ui/Sentence.tsx'
import { GOALS } from '../src/ui/words.ts'
import { fits, tab, watch } from './help.ts'

const retry = 'Seat 3, clear the alarm box now.'
const rounds = sample.scenes.slice(0, 2).map(({ scene }, i) => ({
  madeUp: true, scene: i, wording: i ? retry : FIRST_WORDS, kind: i ? 'new-words' : 'first',
  recordedOn: '2030-01-02', sawRoundBefore: false, goals: [GOALS[i ? 0 : 2]!.goal], reasons: [],
  answers: scene.players.filter(p => p.seat).map(({ seat, x, y, level }) => ({
    seat, path: [{ x, y }], hold: true, endLevel: level, leaveAt: 0, stamp: null,
  })),
}))
const run = { madeUp: true, id: 'test', group: 'Group 1', people: 5, consent: '2030-01-03', recordedOn: '2030-01-02',
  sceneId: sample.scenes[0]!.scene.id, wording: FIRST_WORDS, kind: 'first', sawRoundBefore: false, rounds }

test('keyboard keeps your arrow beside the first five and shows a worse retry', async ({ page }) => {
  const faults = watch(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(content => {
    Object.assign(window, { duckSeason: { address: '/solo/practice/', season: { content, examples: [content], data: { madeUp: true } } } })
  }, { ...sample, recorded: [run] })
  const press = async (name: string) => {
    await tab(page, page.getByRole('button', { name, exact: true }))
    await page.keyboard.press('Enter')
  }
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await press('Draw what you would do')
    await expect(page.getByText(retry, { exact: false })).toHaveCount(0)
    await tab(page, page.getByLabel(/No drawing/))
    await page.keyboard.type('Back')
    await expect(page.getByLabel(/No drawing/)).toHaveValue('Back yard')
    await press('Lock my arrow')
    await expect(page.getByRole('heading', { name: 'None of the five went this way.' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'You', exact: true })).toBeVisible()
    // The big title keeps clear of the menu button above it.
    const top = (await page.locator('h1').boundingBox())!.y - (await page.locator('main').boundingBox())!.y
    expect(top, `title at ${width}`).toBeGreaterThanOrEqual(16)
    const comparison = page.getByRole('region', { name: 'They tried again' })
    await expect(comparison).toBeVisible()
    await expect(page.getByRole('button', { name: 'I read it differently' })).toHaveCount(0)
    const cards = comparison.locator('section')
    await expect(cards).toHaveCount(2)
    await expect(cards.first()).toContainText(FIRST_WORDS)
    await expect(cards.last()).toContainText(retry)
    await expect(cards.last()).toContainText('The words left this open.')
    for (const card of [cards.first(), cards.last()]) {
      await expect(card.locator('[data-arrow]')).toHaveCount(5)
      await expect(card).toContainText('5 people, Jan 2, 2030')
    }
    await expect(page.locator('[data-arrow]')).toHaveCount(16)
    await expect(comparison).not.toContainText(/proved|works|live round|All five are you/i)
    await fits(page)
    await page.reload()
    await expect(comparison).toBeVisible()
    await tab(page, page.getByRole('button', { name: 'Finish with these words' }))
  }
  expect(faults).toEqual([])
})
