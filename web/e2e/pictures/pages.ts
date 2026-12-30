import { expect, type Page, type Route } from '@playwright/test'
import { everyView, find, read } from '../../src/habits/count.ts'
import { files, habit, shipped } from '../../src/habits/testing.ts'
import type { PackedRoom } from '../../src/local/pack.ts'
import { enter, finish, lock, pick, press } from '../help.ts'
import { bigger, type Take } from './steps.ts'

// Keep the request open until the waiting screen has its picture.
async function hold(p: Page, path: string, reply: (r: Route) => Promise<void>) {
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  await p.route(path, async r => { await waiting; await reply(r) }, { times: 1 })
  return release
}

export async function doors(p: Page, take: Take) {
  for (const seat of [true, false]) {
    const path = seat ? '/play' : '/screen'
    await p.goto(path)
    await take(p, seat ? 'Join seat' : 'Join screen', p.getByLabel(/Type the code/))
    if (seat) {
      await press(p, 'Take my seat')
      await take(p, 'Bad code', p.getByRole('alert'))
    }
    await p.goto(path + '?room=missing')
    await take(p, seat ? 'Seat missing' : 'Screen missing', p.getByRole('link', { name: 'Open a room' }))
  }
  await p.goto('/coach?room=wrong')
  await take(p, 'Missing room', p.getByRole('heading', { name: 'That room is not here' }))
  const release = await hold(p, '**/api/rooms', r => r.fulfill({ status: 200, body: '' }))
  await p.goto('/coach')
  try { await take(p, 'Opening', p.getByText('Opening the room.')) }
  finally { release() }
  const links = p.locator('.doors a')
  await expect(links).toHaveCount(6)
  await take(p, 'Empty room', links)
  const big = await p.context().newPage()
  await big.goto((await links.last().getAttribute('href'))!)
  await take(big, 'Empty screen', big.getByText('0 of 5 are here.'))
}

const season = '**/assets/habits-*.json'
export async function waiting(p: Page, take: Take) {
  const release = await hold(p, season, r => r.fulfill({ status: 500, body: '' }))
  await p.goto('/habits')
  try {
    await take(p, 'Loading', p.getByText('Getting the counts'))
    await take(p, 'Slow', p.getByText(/Your connection is slow/))
  } finally { release() }
  await take(p, 'Error', p.getByText('The counts did not load.'))
  await p.context().setOffline(true)
  try { await take(p, 'Offline', p.getByText('You are offline.', { exact: true })) }
  finally { await p.context().setOffline(false) }
}

export async function counts(p: Page, take: Take) {
  await p.goto('/habits')
  const ready = p.locator('[data-seen=habit]')
  await take(p, 'Habit map', ready, 1)
  await press(p, 'More filters')
  await take(p, 'Filters', p.getByRole('button', { name: 'Fewer filters' }), 1)
  await p.getByRole('button', { name: /^Open the later match/ }).first().click()
  await take(p, 'Later matches', p.locator('[data-later]'), 1)
  await p.locator('.hb-box').first().click()
  await take(p, 'Round details', p.locator('.hb-open'), 1)
  await press(p, 'How this was counted')
  await take(p, 'How counted', p.getByRole('dialog', { name: 'How this was counted' }))
  await p.goto('/habits?view=us')
  await take(p, 'Our habits', p.locator('.hb-own'))
  await p.goto('/habits')
  await bigger(p)
  await take(p, 'Big labels', ready, 1)
}

export async function samples(p: Page, take: Take) {
  const team = 'The Extraordinarily Long Named Wanderers of Upper Riverbank'
  for (const [name, h, sign] of [
    ['Empty', habit([]), '[data-seen=none]'],
    ['One round', habit([[1, 1]]), '[data-early="1/1"]'],
    ['Many rounds', habit([[20, 40], [20, 40]]), '[data-early="40/80"]'],
    ['Too few rounds', habit([[0, 3]]), '[data-seen=few]'],
    ['Long name', habit([[8, 12], [9, 12], [7, 12]], [[6, 12]], { team }), '.hb-who'],
  ] as const) {
    await p.route(season, r => r.fulfill({ json: { madeUp: true, habits: [h] } }), { times: 1 })
    await p.goto('/habits?habit=' + h.id)
    if (h.team === team) await expect(p.locator(sign)).toContainText(team)
    await take(p, name, p.locator(sign), 1)
    if (name === 'One round') {
      await press(p, 'Show as a table')
      await take(p, 'Counts table', p.getByRole('button', { name: 'Show as boxes' }), 1)
    }
  }
  const data = shipped()
  const views = everyView(data)
  for (const name of ['Weapon', 'Never', 'Unrecorded', 'Unsearched', 'Spread']) {
    const kind = name.toLowerCase()
    const query = views.find(v => {
      const seen = find(read(new URLSearchParams(v), data), data)
      return (seen.kind === 'empty' ? seen.why : seen.kind) === kind
    })
    expect(query, name).toBeTruthy()
    await p.goto('/habits?' + query)
    await take(p, name, p.locator('[data-seen=' + kind + ']'), 1)
  }
}

export async function saved(p: Page, take: Take) {
  const id = 'v'.repeat(22)
  const api = '**/api/sessions/**'
  await p.goto('/saved')
  await take(p, 'Missing session', p.getByRole('heading', { name: 'This session is missing or was deleted.' }))
  const release = await hold(p, api, r => r.fulfill({ status: 500, json: { madeUp: true } }))
  await p.goto('/saved#' + id)
  try { await take(p, 'Opening session', p.getByRole('heading', { name: 'Opening the session.' })) }
  finally { release() }
  await take(p, 'Session error', p.getByText(/The room server could not/))

  // Save exactly the answer given in this browser, leaving the other four seats empty.
  await p.goto('/')
  await press(p, 'Draw what you would do')
  await pick(p, 'The corner')
  await lock(p).click()
  await press(p, 'Show it with 1 of 5')
  await press(p, 'Finish with these words')
  await finish(p)
  const line = await p.locator('.print .typed').first().innerText()
  const room: PackedRoom = await p.evaluate(() => JSON.parse(sessionStorage['duck-step-' + history.state.usr.step]).room)
  const shown = room.shown[0]!
  const { scene, roundEndsAt, notes, wording, sealHash, sealedAt } = shown
  expect(scene.madeUp).toBe(true)
  const round = { id: shown.id, scene, roundEndsAt, notes, wording, sealHash, sealedAt }
  const original = files().pond.habits.find(h => h.id === notes.habitId)!
  const session = { id, savedAt: sealedAt, rounds: [{ ...shown, habit: original }], card: room.card, line }
  await p.route(api, r => r.fulfill({ json: r.request().method() === 'POST'
    ? { session, visitorToken: 't'.repeat(22), mine: r.request().postDataJSON().draft } : { id, round } }))
  await p.goto('/saved#' + id)
  await take(p, 'Choose seat', p.getByRole('button', { name: 'Seat 1' }))
  await press(p, 'Seat 1')
  await take(p, 'Visitor draws', lock(p), 1)
  await press(p, 'Stay here')
  await enter(lock(p))
  await take(p, 'Saved answers', p.getByRole('button', { name: 'Try a similar round' }), 2)
  await press(p, 'Try a similar round')
  await take(p, 'Try again', p.getByLabel('One sentence for tomorrow'))
  await press(p, 'Draw what you would do')
  await pick(p, 'Far shed')
  await take(p, 'Retry drawing', lock(p), 1)
  await enter(lock(p))
  await press(p, 'Show it with 1 of 5')
  await take(p, 'Retry compare', p.getByText('Your new arrows'), 2)
}

export async function table(p: Page, take: Take) {
  await p.goto('/table?habit=missing')
  await take(p, 'No round', p.getByText('No 3D round for this habit.'))
  await p.goto('/table')
  await take(p, 'Choose paths', p.getByRole('button', { name: 'Open table' }), 1)
  for (const [i, name] of ['Back yard', 'The corner', 'Low road', 'Middle gap', 'Stay here'].entries())
    await p.locator('[name=place' + (i + 1) + ']').selectOption(name)
  for (const [i, n] of ['0', '6', '2', '4'].entries()) await p.locator('[name=leave' + (i + 1) + ']').selectOption(n)
  await take(p, 'Paths filled', p.getByText('Stays', { exact: true }), 1)
  await press(p, 'Open table')
  await take(p, 'Open table', p.locator('main canvas:visible, main section svg.map:visible'))
  await enter(p.locator('main tbody button').first())
  await take(p, 'Follow seat', p.locator('main tbody button[aria-pressed=true]'))
}

export async function pages(p: Page, take: Take) {
  for (const [path, name, heading] of [
    ['/peek', 'Try to peek', 'Try to peek'], ['/cheat', 'Try to cheat', 'Try to cheat'],
    ['/privacy', 'Privacy', 'Privacy'], ['/judges', 'Judges', 'For judges'],
    ['/missing', 'Not found', 'Nobody went here'], ['/how', 'How it works', 'How it works'],
  ] as const) {
    await p.goto(path)
    await take(p, name, p.getByRole('heading', { name: heading, level: 1 }))
  }
  for (const summary of await p.locator('main summary').all()) await enter(summary)
  await take(p, 'Test details', p.locator('main details[open] code'))
  for (const kit of [false, true]) {
    await p.goto(kit ? '/look/kit' : '/story')
    const wheel = p.locator('.wheel')
    await expect(wheel.locator('.disc > .scene')).toHaveCount(4)
    for (const n of [1, 2, 3, 4]) {
      const name = n === 1 ? (kit ? 'Motion kit' : 'Story') : (kit ? 'Kit ' : 'Story ') + n
      await take(p, name, wheel.getByRole('status').filter({ hasText: new RegExp('^' + n + '[.]') }))
      if (n < 4) await enter(wheel.getByRole('button', { name: 'Next' }))
    }
  }
  await press(p, 'Show sky')
  await take(p, 'Sky', p.getByRole('button', { name: 'Show sun' }))
  await press(p, 'Details')
  await take(p, 'Details', p.getByRole('dialog', { name: 'Details' }))
}
