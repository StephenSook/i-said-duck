import { test, expect } from '@playwright/test'
import { fresh, parse, record } from '../../reader/cases/format.ts'
import { readFileSync } from 'node:fs'

test('fake keyboard drawing survives reload, skip, undo and transfer', async ({ page }) => {
  await page.goto('/')
  // On a Mac the down arrow opens the list instead of changing it, so pick the first place directly.
  await page.getByLabel(/No drawing/).selectOption({ index: 1 })
  await page.getByLabel('Use an ability?').selectOption('Drone')
  await page.getByLabel(/Leave at/).press('ArrowRight')
  await page.reload()
  await expect(page.locator('[data-arrow]')).toHaveCount(1)
  await expect(page.getByLabel(/Leave at/)).toHaveValue('1')
  await page.getByText('Skip').click()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Use an ability?')).toHaveValue('Drone')
  await page.getByText('Lock my arrow').click()
  await page.locator('.tabs button').first().click()
  await page.getByText('Stay put').click()
  await page.locator('.marks section').first().getByText('4').click()
  await page.getByText('Nobody').last().click()
  await page.locator('.marks section').last().getByText('2').click()
  await page.getByLabel('I am not sure').check()
  await page.reload()
  await expect(page.getByLabel('I am not sure')).toBeChecked()
  await page.getByText('Save and continue').click()
  const saving = page.waitForEvent('download')
  await page.getByText('Export', { exact: true }).click()
  const path = await (await saving).path()
  const saved = parse(readFileSync(path, 'utf8'))
  expect(saved.rows[0]?.answers).toHaveLength(2)
  expect(saved.rows[0]?.mark).toEqual({ seats: [4], plans: 2, usedAbility: [], unsure: true })
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  page.on('dialog', (d) => d.accept())
  await page.locator('[type=file]').setInputFiles(path)
  await expect(page.getByText('1 of 40 marked')).toBeVisible()
})
test('fake session finishes and exports once all 40 are marked', async ({ page }) => {
  const fake = fresh()
  for (const r of fake.rows.slice(1)) {
    const { scene } = record(r.id)
    const { x, y } = scene.players.find((p) => p.seat === 4)!
    r.answers = [{ seat: 4, roundId: scene.id, path: [{ x, y }], leaveAt: 0, endLevel: 0, stamp: null }]
    r.mark = { seats: [], usedAbility: [], plans: 1, unsure: false }
    r.done = r.review = true
  }
  await page.goto('/')
  page.on('dialog', (d) => d.accept())
  await page.locator('[type=file]').setInputFiles({
    name: 'fake.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fake)),
  })
  await expect(page.getByText('39 of 40 marked')).toBeVisible()
  await page.getByText('Stay put').click()
  for (const b of await page.getByText('Nobody').all()) await b.click()
  await page.locator('.marks section').last().getByText('1').click()
  await page.getByText('Save and continue').click()
  const saving = page.waitForEvent('download')
  await page.getByText('Export all 40').click()
  parse(readFileSync(await (await saving).path(), 'utf8'), true)
})
test.use({ hasTouch: true, reducedMotion: 'reduce' })
for (const [width, height] of [
  [1366, 768],
  [1440, 900],
  [390, 844],
  [360, 640],
] as const) {
  test('fake touch path ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await page.locator('svg').waitFor()
    const box = (await page.locator('svg').boundingBox())!
    await page.touchscreen.tap(box.x + (box.width * 40) / 76, box.y + (box.height * 19) / 52)
    await page.getByText('Lock my arrow').tap()
    await expect(page.locator('.marks')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath('review.png'), fullPage: true })
  })
}

test('fake drag keeps its shape and timing after reopening', async ({ page }) => {
  await page.goto('/')
  const box = (await page.locator('svg').boundingBox())!
  const move = (x: number, y: number) =>
    page.mouse.move(box.x + (x * box.width) / 76, box.y + (y * box.height) / 52, { steps: 8 })
  await move(15, 25)
  await page.mouse.down()
  await move(20, 19)
  await move(40, 19)
  await page.mouse.up()
  const path = page.locator('[data-arrow] path').first()
  const before = await path.getAttribute('d')
  await page.reload()
  await expect(path).toHaveAttribute('d', before!)
  await page.getByText('Lock my arrow').click()
  const saving = page.waitForEvent('download')
  await page.getByText('Export', { exact: true }).click()
  const saved = parse(readFileSync(await (await saving).path(), 'utf8'))
  const answer = saved.rows[0]!.answers[0]!
  expect(answer.path.length).toBeGreaterThan(3)
  expect(answer.strokeMs).toHaveLength(answer.path.length)
})

for (const action of ['Stay here', 'Stay put']) {
  test(`${action} survives reload and transfer`, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: action }).click()
    if (action === 'Stay here') {
      await page.reload()
      await page.getByText('Lock my arrow').click()
    }
    const stayed = page.getByText(/Stayed put/)
    await expect(stayed).toBeVisible()
    await page.reload()
    await expect(stayed).toBeVisible()
    const saving = page.waitForEvent('download')
    await page.getByText('Export', { exact: true }).click()
    const path = await (await saving).path()
    const saved = JSON.parse(readFileSync(path, 'utf8'))
    const answer = saved.rows[0].answers[0]
    expect(answer.path).toHaveLength(1)
    expect(answer.hold).toBeUndefined()
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    page.on('dialog', (d) => d.accept())
    await page.locator('[type=file]').setInputFiles(path)
    await expect(stayed).toBeVisible()
    answer.hold = true
    expect(parse(JSON.stringify(saved)).rows[0]!.answers[0]).not.toHaveProperty('hold')
  })
}
