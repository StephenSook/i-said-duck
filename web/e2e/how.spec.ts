import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'

for (const { heading, text, command } of [
  {
    heading: 'Who reaches the spot?',
    text: 'The reader agreed with 24 out of 30 made-up drawings marked by an AI agent on Dec 26, 2026. We aimed for 26 and missed it.',
    command: 'pnpm -s reader:count',
  },
  {
    heading: 'Is this habit real?',
    text: '1 of 3 made-up habits still held in later matches, May 10, 2030 to Jun 10, 2030.',
    command: 'pnpm habits:count',
  },
  {
    heading: 'Can anyone peek early?',
    text: 'Our tests check 6 screens for hidden information before the reveal.',
    command: 'pnpm -s peek:count',
  },
]) {
  test(`the count and its command fit on one screen under "${heading}"`, async ({ page }) => {
    await page.goto('/how')
    const section = page.locator('section').filter({ has: page.getByRole('heading', { name: heading, exact: true }) })
    const commandLine = section.getByText(command, { exact: true })
    await commandLine.scrollIntoViewIfNeeded()
    await expect(commandLine).toBeInViewport({ ratio: 1 })
    await expect(section.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 })
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })
}

test('the reader score and both guesses match the command at every width', async ({ page }) => {
  const output = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/count_reader.ts'], { encoding: 'utf8' })
  const lines = output.trim().split('\n')
  expect(lines).toHaveLength(2)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/how')
  const block = page.getByText('pnpm -s reader:count', { exact: true }).locator('xpath=../..')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await block.scrollIntoViewIfNeeded()
    for (const line of lines) await expect(block.getByText(line, { exact: true })).toBeInViewport({ ratio: 1 })
    expect(await block.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('the build line fits and any commit link works by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/how')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    const line = page.getByText(/^(This page was built from [0-9a-f]{12}|This is a local build\.|This build has uncommitted changes\.)$/)
    await expect(line).toBeVisible()
    expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const commit = line.getByRole('link')
    const id = (await line.textContent())?.match(/[0-9a-f]{12}$/)?.[0]
    if (id) {
      await expect(commit).toHaveAttribute('href', `https://github.com/StephenSook/i-said-duck/commit/${id}`)
      await commit.focus()
      await expect(commit).toBeFocused()
    } else {
      await expect(commit).toHaveCount(0)
    }
  }
})
