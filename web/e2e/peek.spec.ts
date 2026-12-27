// Reads everything the players' tabs and the big screen ever received, in messages, storage and on the page,
// and looks for what they must not have before the reveal.
import type { Answer, Seat } from '@duck/contracts'
import { expect, test, type Page } from '@playwright/test'
import { draw, lock, openTabs, press, sayIt, sayWhy, type Tabs } from './help.ts'
import { peekScreens } from './peek-screens.ts'
import { leaks } from './peek.ts'

type Heard = { messages: string[]; pages: string[] }
type Listening = { heard: Heard; lines: string[] }

/** Runs before any code of the page: keeps every message on every channel, and every state the page was ever in. */
const listen = () => {
  const w = window as unknown as Listening
  w.heard = { messages: [], pages: [] }
  w.lines = []
  const Real = window.BroadcastChannel
  window.BroadcastChannel = class extends Real {
    constructor(name: string) {
      super(name)
      w.lines.push(name)
      this.addEventListener('message', (e) => w.heard.messages.push(JSON.stringify(e.data)))
    }
  }
  const look = () => { if (document.body && document.body.innerHTML !== w.heard.pages.at(-1)) w.heard.pages.push(document.body.innerHTML) }
  new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true, characterData: true })
}
const everything = (page: Page) => page.evaluate(() => {
  const { heard } = window as unknown as Listening
  const stored = [sessionStorage, localStorage].map((box) => JSON.stringify(Object.entries(box)).replaceAll('\\', ''))
  return { messages: heard.messages, pages: heard.pages, stored, address: [location.href] }
})
const forget = (page: Page) => page.evaluate(() => { const w = window as unknown as Listening; w.heard.messages.length = 0; w.heard.pages.length = 0 })

/** The real arrows, from the only place that holds them all: the coach's own tab. */
const arrows = (coach: Page) => coach.evaluate(() => {
  const slot = Object.keys(sessionStorage).find((k) => k.startsWith('duck-room-'))!
  return (JSON.parse(sessionStorage.getItem(slot)!) as { room: { now: { answers: unknown[] } } }).room.now.answers
}) as Promise<Answer[]>
/** Every way the end of an arrow could be written: as a number in a message, or rounded in a drawing. */
const traces = (a: Answer) => a.path.slice(1).flatMap((p) => [String(p.x), String(p.y), `${p.x.toFixed(2)} ${p.y.toFixed(2)}`]).filter((t) => t.length > 5)

async function peek(seat: Seat | 'screen', page: Page, all: Answer[], also: ('goals')[] = ['goals']) {
  const { messages, pages, stored, address } = await everything(page)
  expect(messages.length, 'the test heard nothing').toBeGreaterThan(0)
  expect(pages.length, 'the test saw nothing').toBeGreaterThan(0)
  const text = [...messages, ...pages, ...stored, ...address].join('\n')
  const found = all.filter((a) => a.seat !== seat && traces(a).some((t) => text.includes(t))).map((a) => `the arrow of seat ${a.seat}`)
  return [...found, ...(also.includes('goals') ? leaks(seat, [...messages, ...stored]) : leaks(seat, messages))]
}

test('before the reveal no other tab ever holds an arrow, the goals, a later count or how many have locked', async ({ context }, info) => {
  test.skip(info.project.name !== 'laptop', 'the same messages on every size')
  test.setTimeout(90_000)
  await context.addInitScript(listen)
  const { coach, players, big } = await openTabs(context) as Tabs
  await sayIt(coach, 'Somebody clear the alarm box before we go in.')

  const drawRound = async () => {
    for (const [i, page] of players.entries()) {
      await draw(page, 3.13 + i * 0.37, 1.29 + i * 0.31)
      await page.getByLabel(/Leave at/).fill(String(i + 1))
      await lock(page).click()
      await sayWhy(page, 'clear')
    }
    await expect(coach.getByText('5 of 5 locked')).toBeVisible()
    const all = await arrows(coach)
    expect(all.map((a) => a.seat).sort()).toEqual([1, 2, 3, 4, 5])
    for (const a of all) expect(traces(a).length, `seat ${a.seat} has nothing to look for`).toBeGreaterThan(2)
    return all
  }

  const first = await drawRound()
  for (const seat of peekScreens) {
    const page = seat === 'screen' ? big : players[seat - 1]!
    expect(await peek(seat, page, first), `screen ${seat}`).toEqual([])
    if (seat === 'screen') continue
    // The search does work: each player's own arrow is there to be found.
    expect(await peek('screen', page, first.filter((a) => a.seat === seat)), `seat ${seat}, own arrow`).toEqual([`the arrow of seat ${seat}`])
  }

  await press(coach, 'Show all five')
  await expect(big.locator('[data-arrow]')).toHaveCount(5)
  // After the reveal the same search finds all of it.
  const after = await peek('screen', big, first)
  expect(after).toEqual(expect.arrayContaining(['the arrow of seat 1', 'the arrow of seat 5', 'the good answers', 'a later count']))

  // A second round: what was shown before may stay, but the new arrows may not leak.
  await press(coach, 'Change the words')
  await press(coach, 'Try it on a similar round')
  await expect(lock(players[0]!)).toBeVisible()
  for (const page of [...players, big]) await forget(page)
  const second = await drawRound()
  for (const [i, page] of players.entries()) expect(await peek((i + 1) as Seat, page, second, []), `round 2, seat ${i + 1}`).toEqual([])

  // Plant one: send seat 2 what only the coach may have. The same search must catch it.
  const line = (await players[1]!.evaluate(() => (window as unknown as Listening).lines)).find((n) => !/-(door|bell)$/.test(n))!
  await coach.evaluate(([name, text]) => { const c = new BroadcastChannel(name!); c.postMessage(JSON.parse(text!)); c.close() }, [line, JSON.stringify({ type: 'news', arrow: second[0], goals: [{ how: 'clear-with-ability' }] })] as const)
  await expect.poll(() => peek(2, players[1]!, second, [])).toEqual(['the arrow of seat 1', 'the good answers'])
})
