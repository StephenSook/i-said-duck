import { expect, test } from '@playwright/test'
import constants from '@duck/contracts/constants.json' with { type: 'json' }
import { pnpm } from '../../scripts/pnpm.ts'

test('the shake limit and cutoff match the reader', async ({ page }) => {
  await page.goto('/how')
  const section = page.locator('section').filter({ hasText: 'Who reaches the spot?' })
  await expect(section).toContainText(`up to ${constants.shakes.toLocaleString('en-US')} times`)
  await expect(section).toContainText(`more than 1 time in ${1 / constants.unsureAbove}`)
  await expect(section).toContainText('The first report gave away some answers.')
})

for (const { heading, text, command } of [
  {
    heading: 'Who reaches the spot?',
    text: 'The reader agreed with 24 out of 30 made-up drawings marked by an AI agent on Dec 26, 2026. We aimed for 26 and missed it.',
    command: 'pnpm -s reader:count',
  },
  {
    heading: 'Is this habit real?',
    text: '1 of 3 made-up habits still held in later matches, May 10, 2030 to Jun 10, 2030.',
    command: 'pnpm -s habits:count',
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
    await section.locator('summary').click()
    const commandLine = section.getByText(command, { exact: true })
    await commandLine.scrollIntoViewIfNeeded()
    await expect(commandLine).toBeInViewport({ ratio: 1 })
    await expect(section.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 })
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })
}

test('every result matches the command printed beside it at every width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/how')
  // The page loads by itself after the shell. Counting too early opens nothing.
  await expect(page.locator('.how summary').first()).toBeVisible()
  for (const summary of await page.locator('.how summary').all()) await summary.click()
  await expect(page.getByText('The same AI agent drew and marked the cases. No person has checked the marks.')).toBeVisible()
  const commands = page.locator('main code').filter({ hasText: /^pnpm / })
  await expect(commands).toHaveCount(3)
  for (const command of await commands.all()) {
    const name = await command.innerText()
    expect(name).toMatch(/^pnpm -s (reader|habits|peek):count$/)
    const lines = pnpm(name.split(' ').slice(1)).trim().split(/\r?\n/)
    expect(lines).toHaveLength(name.includes('reader') ? 3 : 1)
    const block = command.locator('xpath=../..')
    const results = block.locator('p:not(.note)')
    await expect(results).toHaveText(lines)
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 768 })
      await block.scrollIntoViewIfNeeded()
      await expect(command).toBeInViewport({ ratio: 0.98 })
      for (const result of await results.all()) await expect(result).toBeInViewport({ ratio: 0.98 })
      expect(await block.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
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
