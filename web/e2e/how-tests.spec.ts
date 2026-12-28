import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { enter } from './help.ts'

test('short answers come first, scores stay visible and print shows all the tests', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/how')
  const tests = page.locator('.how details')
  await expect(tests).toHaveCount(3)
  for (const block of await tests.all()) {
    const summary = block.locator('summary')
    const command = block.locator('code')
    await expect(block.locator('xpath=preceding-sibling::p[1]')).toBeVisible()
    await expect(command).toBeHidden()
    await enter(summary)
    await expect(command).toBeVisible()
    const name = await command.innerText()
    expect(name).toMatch(/^pnpm -s (reader|peek|habits):count$/)
    const lines = execFileSync(process.execPath, [process.env.npm_execpath!, ...name.split(' ').slice(1)], { encoding: 'utf8' }).trim().split(/\r?\n/)
    await expect(block.locator('p:not(.note)')).toHaveText(lines)
    const score = lines[0]!.match(/\d+ (?:out of \d+|of \d+|screens)/)![0].replace('out of', 'of')
    await expect(summary).toContainText('See the test: ' + score)
    if (name.includes('reader')) await expect(block).toContainText('The same AI agent drew and marked the cases. No person has checked the marks. The first report gave away some answers.')
    await page.waitForTimeout(450) // the page ignores a second press that comes too soon
    await summary.press('Space')
    await expect(command).toBeHidden()
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 768 })
      expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(48)
      expect(await block.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
  }
  await page.emulateMedia({ media: 'print' })
  for (const line of await tests.locator('p').all()) await expect(line).toBeVisible()
})
