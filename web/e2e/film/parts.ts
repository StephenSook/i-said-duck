import { expect, type Page } from '@playwright/test'
import habits from '../../../content/made-up/habits.json' with { type: 'json' }
import { hand, scrollDown, type Hand } from './hand.ts'

type Step = { name: string; run: (h: Hand) => Promise<void>; moving?: boolean; holdMs?: number }
export type Part = { name: string; path: string; setup?: Step[]; steps: Step[]; openingMs?: number }

const step = (name: string, run: Step['run'], holdMs?: number): Step => ({ name, run, holdMs })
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
      await press(button(page, 'Skip'))
      await page.getByRole('heading', { name: again ? 'Seat 2 has the job.' : '5 arrows, 5 plans.', exact: true }).waitFor()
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
const together = 'Show coach and player side by side'
const phone = (page: Page) => page.getByRole('region', { name: /Phone, seat 1/i })
const example = (page: Page) => page.locator('dialog[open][data-made-up="true"]')
const habit = (page: Page) => page.getByRole('region', { name: 'The habit', exact: true })
const geese = habits.habits.find(h => h.id === 'geese-pondside-alarm')!

async function checkCount(page: Page, part: 'early' | 'later') {
  const { hits, rounds, series } = geese[part]
  const count = `${hits} of ${rounds}`
  const name = `${part === 'early' ? 'First' : 'Later'} ${series} matches: ${count} rounds`
  // The named headings are below the map. Check the big number in the shot too.
  await page.getByRole('heading', { name, exact: true }).waitFor()
  const number = habit(page).locator(`[data-${part}]`).getByRole('paragraph')
    .filter({ hasText: new RegExp(`^${count}\\s*rounds$`) })
  await expect(number).toBeInViewport({ ratio: 1 })
}

export const parts: Part[] = [
  { name: 'home', path: '/', steps: [
    step('Read the sentence', async ({ page }) => {
      await page.getByText('The coach says', { exact: true }).scrollIntoViewIfNeeded()
    }),
    begin,
  ] },
  { name: 'arrows', path: '/', setup: [begin], steps: first },
  { name: 'reveal', path: '/', setup: solo.slice(0, -1), steps: [
    // The arrows land first, then the faces and the headline. Nothing else may start before they are read.
    { ...first.at(-1)!, holdMs: 6000 },
    step('Play it back', async ({ page, press }) => {
      await press(button(page, 'Play it back'))
      await page.getByRole('slider', { name: /Second/ }).waitFor()
    }),
    step('End of replay', async ({ page, park }) => {
      await button(page, 'Play again').waitFor({ timeout: 30_000 })
      await park()
    }),
  ] },
  { name: 'compare', path: '/', setup: solo, steps: [...second,
    step('Read the note', async ({ page }) => {
      const note = page.getByText(/We cannot tell if the new words helped\./)
      await note.evaluate(el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }))
      await expect(note).toBeInViewport({ ratio: 1 })
    }, 5000),
  ] },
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
    step('Pick another team', async ({ page, aim, press }) => {
      const team = page.getByRole('form', { name: 'Filters' }).getByLabel('Opponent')
      if (!await team.isVisible()) await press(button(page, 'More filters'))
      await aim(team)
      if (await team.inputValue() === 'Lanterns') throw Error('Already on Lanterns')
      await team.selectOption('Lanterns')
      await page.getByRole('region', { name: 'The habit' }).getByText(/Lanterns set/i).first().waitFor()
    }),
    step('Open later rounds', async ({ page, press }) => {
      await press(page.getByRole('button', { name: /Open the later match/ }).first())
      await page.getByRole('heading', { name: /^Later match/ }).waitFor()
    }),
  ] },
  { name: 'story', path: '/story', steps: [
    step('Read the title', async ({ page }) => { await page.getByRole('heading', { name: 'Duck!' }).first().waitFor() }),
    { name: 'Scroll to the end', moving: true, run: ({ page }) => scrollDown(page) },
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
    { name: 'Draw on the phone', moving: true, run: ({ draw }) => draw(1, false) },
    step('Lock on the phone', async ({ page, press }) => {
      await press(phone(page).getByRole('button', { name: 'Lock my arrow' }))
      const coach = page.getByRole('region', { name: 'Coach screen' })
      const count = coach.getByRole('heading', { name: '1 of 5 locked' })
      await count.waitFor()
      await count.scrollIntoViewIfNeeded()
      await expect(count).toBeInViewport({ ratio: 1 })
      await expect(coach.locator('[data-arrow]')).toHaveCount(0)
    }, 4000),
  ] },
  { name: 'example', path: '/', openingMs: 0, setup: [
    step('Play the example', async ({ page, press }) => {
      await press(button(page, 'Play the example'))
      await example(page).waitFor({ timeout: 30_000 })
    }),
  ], steps: [
    step('First arrow', async ({ page }) => {
      await example(page).locator('[data-arrow]').first().waitFor()
    }, 0),
    step('Count the plans', async ({ page }) => {
      await example(page).locator('.big-words + p').first().filter({ hasText: /^5 arrows, 5 plans\.$/ }).waitFor()
    }, 0),
    step('Change the words', async ({ page }) => {
      const demo = example(page)
      if (await demo.locator('.example-pair').count()) return
      await demo.locator('del').filter({ hasText: 'Somebody' }).waitFor()
      await demo.locator('ins').filter({ hasText: 'Seat 2,' }).waitFor()
    }, 0),
    step('See who has the job', async ({ page }) => {
      const last = example(page).locator('.example-round').last()
      await last.getByText('Seat 2 has the job.', { exact: true }).waitFor()
      await last.getByText('5 arrows, 5 plans.', { exact: true }).waitFor()
      await expect(last.locator('[data-arrow]')).toHaveCount(5)
    }, 2000),
  ] },
  { name: 'habit-to-round', path: `/habits?habit=${geese.id}`, setup: [
    step('First count', ({ page }) => checkCount(page, 'early')),
  ], steps: [
    step('Open the later matches', async ({ page, press }) => {
      await press(habit(page).getByRole('button', { name: 'Open the later matches', exact: true }))
      await checkCount(page, 'later')
      await checkCount(page, 'early')
    }, 5000),
    step('Practise this', async ({ page, press }) => {
      await press(habit(page).getByRole('link', { name: 'Practise this', exact: true }))
      await button(page, 'Draw what you would do').waitFor()
      const sentence = page.getByRole('paragraph').filter({ hasText: /The coach says\s*"[^"]+"/ })
      await expect(sentence).toBeInViewport({ ratio: 1 })
    }, 1500),
  ] },
  { name: 'built', path: '/judges', steps: [
    step('See the tasks', async ({ page, press }) => {
      await press(page.getByRole('link', { name: 'See the tasks', exact: true }))
      await expect(page.getByRole('heading', { name: 'Built with JetBrains tools' })).toBeInViewport({ ratio: 1 })
    }, 1500),
    { name: 'Scroll the tasks', moving: true, holdMs: 500, run: ({ page }) => scrollDown(page, 1100) },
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
