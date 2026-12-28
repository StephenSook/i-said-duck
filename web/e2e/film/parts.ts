import type { Page } from '@playwright/test'
import { hand, scrollStory, type Hand } from './hand.ts'

type Step = { name: string; run: (h: Hand) => Promise<void>; moving?: boolean }
export type Part = { name: string; path: string; setup?: Step[]; steps: Step[] }

const step = (name: string, run: Step['run']): Step => ({ name, run })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const seat = (page: Page, n: number) => page.getByRole('heading', { name: `Seat ${n} of 5`, exact: true }).waitFor()
const begin = step('Draw what you would do', async ({ page, press }) => {
  await press(button(page, 'Draw what you would do'))
  await seat(page, 1)
})

function round(again: boolean) {
  return [1, 2, 3, 4, 5].flatMap(n => [
    { name: 'Draw seat ' + n, moving: true, async run({ page, draw, aim }: Hand) {
      await seat(page, n)
      await draw(n, again)
      if (again && n === 2) {
        const ability = page.getByLabel(/Use an ability/)
        await aim(ability)
        await ability.selectOption('Drone')
      }
      if (!await button(page, 'Lock my arrow').isEnabled()) throw Error('No arrow for seat ' + n)
    } },
    step('Lock seat ' + n, async ({ page, press }) => {
      await press(button(page, 'Lock my arrow'))
      if (n < 5) return seat(page, n + 1)
      await page.getByRole('heading', { name: again ? 'Seat 2 has the job.' : '5 arrows, 4 plans.', exact: true }).waitFor()
      if (again) await page.locator('.reveal-said').getByText('5 arrows, 5 plans.', { exact: true }).waitFor()
      await button(page, again ? 'Put both side by side' : 'Change the words').waitFor()
    }),
  ])
}

const first = round(false)
const second = [
  step('Change the words', async ({ page, press }) => {
    await press(button(page, 'Change the words'))
    await page.getByRole('radio', { name: /Say who/i, checked: true }).waitFor()
    await page.getByLabel('New sentence').scrollIntoViewIfNeeded()
  }),
  step('Try it on a similar round', async ({ page, press }) => {
    await press(button(page, 'Try it on a similar round'))
    await seat(page, 1)
  }),
  ...round(true),
  step('Put both side by side', async ({ page, press }) => {
    await press(button(page, 'Put both side by side'))
    for (const name of ['First words', 'New words']) await page.getByRole('heading', { name }).waitFor()
  }),
]

const solo = [begin, ...first]
const together = 'Show all screens side by side'
const phone = (page: Page) => page.getByRole('region', { name: /Phone, seat 1/i })

export const parts: Part[] = [
  { name: 'home', path: '/', steps: [
    step('Read the sentence', async ({ page }) => {
      await page.getByText('The coach says', { exact: true }).scrollIntoViewIfNeeded()
    }),
    begin,
  ] },
  { name: 'arrows', path: '/', setup: [begin], steps: first },
  { name: 'reveal', path: '/', setup: solo.slice(0, -1), steps: [
    first.at(-1)!,
    step('Play it back', async ({ page, press }) => {
      await press(button(page, 'Play it back'))
      await page.getByRole('slider', { name: /Second/ }).waitFor()
    }),
    step('End of replay', async ({ page, park }) => {
      await button(page, 'Play again').waitFor({ timeout: 30_000 })
      await park()
    }),
  ] },
  { name: 'compare', path: '/', setup: solo, steps: second },
  { name: 'card', path: '/', setup: [...solo, ...second], steps: [
    step('Write the last line', async ({ page, press }) => {
      await press(button(page, 'Write the last line'))
      await page.getByRole('heading', { name: 'The last line' }).waitFor()
      const open = page.getByRole('checkbox', { name: /Leave this open/ })
      if (await open.isVisible() && !await open.isChecked()) await press(open)
    }),
    step('Make the card', async ({ page, press }) => {
      await press(button(page, 'Make the card'))
      await button(page, 'Print it').waitFor()
      await page.getByRole('heading', { level: 1 }).scrollIntoViewIfNeeded()
    }),
  ] },
  { name: 'habits', path: '/habits', steps: [
    step('Pick another team', async ({ page, aim }) => {
      const team = page.getByRole('form', { name: 'Filters' }).getByLabel('Opponent')
      await aim(team)
      if (await team.inputValue() === 'Lanterns') throw Error('Already on Lanterns')
      await team.selectOption('Lanterns')
      await page.getByRole('region', { name: 'The habit' }).getByText(/Lanterns set/i).first().waitFor()
    }),
    step('Open later rounds', async ({ page, press }) => {
      await press(page.getByRole('button', { name: /Open the later match/ }).first())
      await page.getByRole('heading', { name: /^Later match/ }).waitFor()
    }),
    step('Open one round', async ({ page, press }) => {
      const rounds = page.getByRole('region', { name: 'Every round' })
      await press(rounds.getByRole('button', { name: /^Round( \d+)?, (yes|no)/ }).last())
      await rounds.getByRole('button', { expanded: true, name: /^Round/ }).waitFor()
    }),
  ] },
  { name: 'story', path: '/story', steps: [
    step('Read the title', async ({ page }) => { await page.getByRole('heading', { name: 'Duck!' }).first().waitFor() }),
    { name: 'Scroll to the end', moving: true, run: ({ page }) => scrollStory(page) },
  ] },
  { name: 'demo', path: '/demo', steps: [
    step('Coach and phone', async ({ page, press }) => {
      if (await button(page, together).isVisible()) await press(button(page, together))
      await page.getByRole('region', { name: 'Coach screen' }).waitFor()
      await phone(page).waitFor()
    }),
    step('Show the drawing pad', async ({ page, press }) => {
      const lock = page.getByRole('button', { name: /Lock the words/ })
      if (await lock.isVisible()) await press(lock)
      await phone(page).getByRole('button', { name: 'Lock my arrow' }).waitFor()
      await phone(page).evaluate(el => el.scrollIntoView({ block: 'start' }))
    }),
  ] },
]

export async function prepare(page: Page, part: Part) {
  page.setDefaultTimeout(10_000)
  await page.goto(part.path)
  await page.getByRole('main').waitFor()
  if (part.path === '/demo' && await page.getByRole('link', { name: 'Back to the first page' }).isVisible()) {
    console.warn('/demo is missing. Filming the side-by-side demo on /together.')
    await page.goto('/together')
    await button(page, together).waitFor()
  }
  if (part.path === '/') await button(page, 'Draw what you would do').waitFor()
  if (part.path === '/habits') await page.getByRole('region', { name: 'The habit' }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  const h = await hand(page)
  for (const step of part.setup ?? []) await step.run(h)
  return h
}
