import { expect, test } from '@playwright/test'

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
