import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { database, quote, set } from '../../scripts/match_db.ts'
import { soloFiles } from '../src/habits/testing.ts'
import { names } from '../src/source/read.ts'
import { enter, finish, fits, lock, openTabs, pick, press, sayIt } from './help.ts'

// Run this file alone. The local switch applies to every room in the database.
test.skip(!process.env.LIVE_URL, 'Run LIVE=1 pnpm e2e --project=laptop match-rooms.spec.ts')
test.use({ reducedMotion: 'reduce' })

function upload(from: string, rooms: string) {
  const files = soloFiles(false)
  const roof = files.maps.maps.find(m => m.name === 'rooftops')!
  roof.places.find(p => p.name === 'Roof hatch')!.name = 'Sky door'
  mkdirSync(join(from, 'season'), { recursive: true })
  for (const [key, file] of Object.entries(names)) {
    writeFileSync(join(from, file + '.json'), JSON.stringify(files[key as keyof typeof files]))
  }
  const pair = soloFiles(true).scenes.filter(r => r.scene.map === roof.name).slice(0, 2)
  const habit = files.season.habits.find(h => h.id === pair[0]!.habitId)!
  const habitId = 'roof-drill'
  const scenes = pair.map((r, i) => ({
    ...r, use: 'room', habitId, approvedBy: 'us', pickedBecause: 'Made-up test pair.',
    similarId: 'drill-' + (1 - i), scene: { ...r.scene, id: 'drill-' + i,
      players: r.scene.players.map(p => p.seat ? { ...p, seat: p.seat % 5 + 1 } : p) },
  }))
  writeFileSync(rooms, JSON.stringify({ madeUp: true, habits: [{ ...habit, id: habitId }], scenes }))
  execFileSync('pnpm', ['data:push', '--from', from, '--rooms', rooms, '--local'], { stdio: 'inherit' })
}

const switchTo = (mode: string) => execFileSync('pnpm', ['data:switch', mode, '--local'], { stdio: 'inherit' })
const words = 'Check the door before we go in.'

test('a second season plays, saves and closes on all seven screens', async ({ context, page }, info) => {
  test.skip(info.project.name !== 'laptop', 'Sets all four sizes here.')
  test.setTimeout(120_000)
  const version = 'test-' + randomUUID()
  const original = database("SELECT name, value FROM settings WHERE name IN ('DATA_MODE', 'MATCH_VERSION')", '--local')
  try {
    upload(info.outputPath(version), info.outputPath('rooms.json'))
    switchTo('match')
    const { coach, players, big, faults, all } = await openTabs(context)
    await expect(coach).toHaveURL(/\/coach\?room=[\w-]{22}$/)
    await expect(coach.locator('fieldset')).toContainText('Rooftops')
    await expect(coach.locator('fieldset .source-tag')).toHaveText('Counted in made-up rounds')
    for (const phone of players) await expect(phone.locator('main .source-tag')).toHaveCount(0)
    await press(coach, 'Write the sentence')
    await expect(coach.locator('svg.map')).toHaveAttribute('aria-label', /Sky door/)
    await coach.getByLabel('One sentence for tomorrow').fill(words)
    await enter(coach.getByRole('button', { name: /Lock the words/ }))
    await expect(big!.locator('svg.map')).toHaveAttribute('aria-label', /Sky door/)
    for (const [i, phone] of players.entries()) {
      await phone.setViewportSize({ width: [320, 390, 768, 1366, 390][i]!, height: 844 })
      await expect(phone.locator('main .source-tag').first()).toHaveText('Counted in made-up rounds')
      await expect(phone.locator('svg.drawing')).toHaveAttribute('aria-label', /Rooftops.*Sky door/)
      await pick(phone, 'Sky door')
      await fits(phone)
      await enter(lock(phone))
    }
    await press(coach, 'Show all five')
    for (const phone of players) await press(phone, 'Show it on this phone')
    for (const tab of all) {
      await expect(tab.locator('.reveal-map [data-arrow]')).toHaveCount(5)
      await expect(tab.getByLabel('Paths')).toContainText('Sky door')
    }
    await press(big!, 'Table view')
    await expect(big!.getByRole('button', { name: 'Follow 1' })).toBeVisible()
    await expect(big!.getByLabel('Paths').last()).toContainText('Sky door')
    await press(coach, /Write the last line|Finish with these words/)
    await finish(coach)
    await expect(coach.locator('.result-card')).toContainText('Sky door')
    await press(coach, 'Save for someone new')
    const saved = coach.getByRole('region', { name: 'Save for someone new' }).getByRole('link')
    await expect(saved).toBeVisible()
    await page.goto((await saved.getAttribute('href'))!)
    await press(page, 'Seat 3')
    await pick(page, 'Sky door')
    await enter(lock(page))
    const answers = page.getByRole('region', { name: 'Saved answers', exact: true })
    await expect(answers.locator('[data-arrow]')).toHaveCount(5)
    await expect(page.getByText(/Seat 3 ends at Sky door/).first()).toBeVisible()
    await page.reload()
    await expect(answers.getByLabel('Paths')).toContainText('Sky door')
    await expect(page.locator('main .source-tag').first()).toHaveText('Counted in made-up rounds')
    await press(coach, 'Delete this session')
    const removed = coach.waitForResponse(r => r.request().method() === 'DELETE' && r.url().includes('/api/sessions/'))
    await press(coach, 'Yes, delete it')
    expect((await removed).status()).toBe(204)
    expect(faults).toEqual([])

    const second = await openTabs(context)
    await sayIt(second.coach, words)
    await expect(second.big!.locator('svg.map')).toHaveAttribute('aria-label', /Sky door/)
    for (const phone of second.players) await expect(phone.locator('svg.drawing')).toBeVisible()
    await press(second.players[0]!, 'Stay here')
    switchTo('made-up')
    await lock(second.players[0]!).click()
    for (const tab of second.all) {
      await expect(tab.getByText('This room has closed.')).toBeVisible()
      await expect(tab.locator('svg.map, [data-arrow], main .source-tag')).toHaveCount(0)
      await expect(tab.locator('main')).not.toContainText(words)
    }
    expect(second.faults).toEqual([])
  } finally {
    database(["DELETE FROM settings WHERE name IN ('DATA_MODE', 'MATCH_VERSION');",
      ...original.map(row => set(String(row.name), String(row.value))),
      'DELETE FROM match_files WHERE version = ' + quote(version) + ';'].join('\n'), '--local')
  }
})
