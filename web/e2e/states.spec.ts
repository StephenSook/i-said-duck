import { expect, test, type Page } from '@playwright/test'
import { finish, fits, lock, openTabs, pick, press, sayIt, sayWhy, TAB, watch, whole } from './help.ts'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

test('room loading holds the screen, then the form keeps rejected words and an offline arrow', async ({ page, context }) => {
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/rooms', async route => { await waiting; await route.fulfill({ status: 200, body: '' }) })
  await page.goto('/coach')
  const card = page.locator('main [aria-busy=true]')
  await expect(card).toContainText('Opening the room.')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await whole(page)
    expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(640)
  }
  release()
  const player = await context.newPage()
  await player.goto((await page.locator('.doors a').first().getAttribute('href'))!)
  await press(page, 'Write the sentence')
  const text = page.getByLabel('One sentence for tomorrow')
  await text.fill('???')
  await press(page, 'Lock the words')
  await expect(page.getByRole('alert')).toContainText('Write one sentence')
  await expect(text).toHaveValue('???')
  await text.fill('Watch the corner.')
  await press(page, 'Lock the words')
  await pick(player, 'The corner')
  const arrow = player.locator('[data-arrow] path').first()
  const shape = await arrow.getAttribute('d')
  expect(shape).toBeTruthy()
  await context.setOffline(true)
  await expect(player.getByText(/You are offline/)).toBeVisible()
  await expect(arrow).toHaveAttribute('d', shape!)
  await expect(player.locator('main')).toContainText('Watch the corner.')
  await context.setOffline(false)
  await fits(player)
})

test('wait for the group, then show all five at once and let a phone choose', async ({ context }) => {
  const { coach, players, big } = await openTabs(context)
  await sayIt(coach, 'Watch the corner.')
  await expect(big!.getByRole('status')).toContainText('Getting the five answers')
  for (const p of players) {
    await pick(p, 'The corner')
    await lock(p).click()
    await expect(p.getByText(/Which word/)).toBeVisible()
    await expect(big!.locator('[data-arrow]')).toHaveCount(0)
  }
  await big!.evaluate(() => {
    const root = document.querySelector('main')!
    new MutationObserver(() => {
      const n = root.querySelectorAll('[data-arrow]').length
      if (n && n !== 5) root.dataset.partial = String(n)
    }).observe(root, { childList: true, subtree: true })
  })
  await press(coach, 'Show all five')
  await expect(big!.locator('[data-arrow]')).toHaveCount(5)
  await expect(big!.locator('main')).not.toHaveAttribute('data-partial')
  const phone = players[0]!
  await expect(phone.getByRole('status')).toContainText('Look at the big screen if')
  await press(phone, 'Show it on this phone')
  await expect(phone.locator('[data-arrow]')).toHaveCount(5)
})

test('opening, curtain and menu accept the first press while moving', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('[data-opening]')).toHaveAttribute('data-opening', 'moving')
  await press(page, 'Menu')
  const dialog = page.locator('dialog.menu')
  await expect(dialog).toBeVisible()
  await dialog.evaluate(node => node.getAnimations({ subtree: true }).forEach(a => { a.pause(); a.currentTime = 50 }))
  const close = (await button(page, 'Close').boundingBox())!
  await page.mouse.click(close.x + close.width / 2, close.y + close.height / 2)
  expect(await dialog.evaluate(e => e.hasAttribute('open'))).toBe(false)
  await press(page, 'Draw what you would do')
  await expect(lock(page)).toBeVisible()
  await page.goto('/look/kit')
  await press(page, 'Show sky')
  await expect(page.locator('.paint')).toHaveCSS('pointer-events', 'none')
  await press(page, 'Details')
  await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible()
})

// Count clicks at the target, after the document guard. A second press can hit a different button.
function walk() {
  const found = new Set<string>()
  const covered = new Set<string>()
  const names = async (p: Page) => {
    const labels = await p.locator('button:visible:enabled:not([aria-disabled=true])').evaluateAll(nodes =>
      nodes.filter(n => !n.closest('[inert]')).map(n => n.getAttribute('aria-label') || n.textContent!.trim()))
    for (const name of labels) found.add(name)
  }
  const twice = async (p: Page, name: string, how: string, target = button(p, name)) => {
    await expect(target).toBeVisible()
    await expect(target).toBeEnabled()
    // Separate pairs, never the two presses in a pair. Each target scrolls to the same spot.
    if (how !== 'mouse') await p.waitForTimeout(420)
    await names(p)
    await target.evaluate(e => {
      e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const root = document.body
      root.dataset.actions = ''
      if (!root.dataset.counting) {
        root.dataset.counting = 'yes'
        root.addEventListener('click', event => {
          const hit = (event.target as Element).closest('button')
          if (hit) root.dataset.actions += hit === document.querySelector('[data-expecting]') ? '1' : '2'
        }, true)
      }
      document.querySelector('[data-expecting]')?.removeAttribute('data-expecting')
      e.setAttribute('data-expecting', '')
    })
    if (how === 'Enter') {
      await target.focus()
      await p.keyboard.press('Enter')
      await p.keyboard.press('Enter')
    } else {
      const box = (await target.boundingBox())!
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      if (how === 'mouse') await p.mouse.dblclick(x, y)
      else { await p.touchscreen.tap(x, y); await p.touchscreen.tap(name === 'Stay here' ? x + 20 : x, y) }
    }
    expect(await p.locator('body').getAttribute('data-actions'), how + ' ' + name).toBe('1')
    covered.add(name)
  }
  return { twice, check(min: number) {
    expect([...found].filter(n => !covered.has(n))).toEqual([])
    expect(covered.size).toBeGreaterThanOrEqual(min)
  } }
}

test.describe('double press', () => {
  test.use({ hasTouch: true })
  for (const [map, habit, how] of [
    ['Pondside', 'geese-pondside-alarm', 'Enter'],
    ['Rooftops', 'kettles-rooftops-defence-alarmbot', 'touch'],
    ['Courtyard', 'teapots-courtyard-defence-turret', 'mouse'],
  ] as const) {
    test('take back a waiting arrow once by ' + how, async ({ context }) => {
      const { coach, players } = await openTabs(context, { seats: 1, big: false })
      const phone = players[0]!
      await phone.emulateMedia({ reducedMotion: 'reduce' })
      await sayIt(coach, 'Watch the corner.')
      await press(phone, 'Stay here')
      const ability = phone.getByLabel(/Use an ability/)
      await ability.selectOption('Drone')
      await coach.goto('about:blank')
      await expect(phone.getByText(/The coach left/)).toBeVisible()
      const { twice } = walk()
      await twice(phone, 'Lock my arrow', how)
      await twice(phone, 'Edit my arrow', how)
      await expect(lock(phone)).toBeEnabled()
      await expect(ability).toBeEnabled()
      await expect(ability).toHaveValue('Drone')
      await expect(button(phone, 'Stay here')).toHaveAttribute('aria-pressed', 'true')
      await coach.goBack()
      await expect(phone.getByText(/The coach left/)).toHaveCount(0)
      await expect(coach.getByText('0 of 5 locked')).toBeVisible()
    })

    test('practise the missed goal once from ' + map + ' by ' + how, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/?habit=' + habit)
      if (map === 'Courtyard') await page.getByLabel('Way in').selectOption({ label: 'Bakery door' })
      await press(page, 'Draw what you would do')
      await press(page, 'Stay here')
      await lock(page).click()
      await press(page, 'Show it with 1 of 5')
      await press(page, 'Finish with these words')
      if (map === 'Courtyard') {
        await page.getByLabel('What will we change on defence?').fill('Move the turret.')
        await press(page, 'Make the card')
      } else await finish(page)
      const next = button(page, 'Try a new round')
      await expect(next).toBeVisible()
      await expect(page.locator('.print')).toContainText('The job was one person clearing the spot. It did not happen this time. The next round needs it too.')
      await next.focus()
      await page.keyboard.press(TAB)
      await expect(button(page, 'Another team')).toBeFocused()
      for (const width of [320, 390, 768, 360, 1366]) {
        await page.setViewportSize({ width, height: 768 })
        await fits(page)
      }
      if (how === 'touch') await page.setViewportSize({ width: 360, height: 640 })
      await walk().twice(page, 'Try a new round', how)
      await expect(page).toHaveURL(map === 'Pondside' ? /round=roof-1&step=draw/ : /round=pond-1&step=draw/)
      await expect(lock(page)).toBeDisabled()
      await expect(page.locator('main')).toContainText(/of \d+ rounds, .* to /)
      await expect(page.locator('main')).not.toContainText(/out of date|later matches|answers you would/i)
      await expect(page.locator('[data-arrow]')).toHaveCount(0)
      await pick(page, map === 'Pondside' ? 'Roof hatch' : 'The corner')
      await expect(lock(page)).toBeEnabled()
    })
  }

  for (const without of ['a connection', 'storage']) {
    test('practise the missed goal on another map without ' + without, async ({ page, context }) => {
      if (without === 'storage') await page.addInitScript(() => { Storage.prototype.setItem = () => { throw Error('blocked') } })
      await page.goto('/')
      await page.waitForLoadState('networkidle')
      await press(page, 'Draw what you would do')
      await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
      await page.waitForLoadState('networkidle')
      if (without === 'a connection') {
        // The other maps load last, a moment after the network first looks idle.
        await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => /OtherMaps-.*\.js/.test(r.name) && (r as PerformanceResourceTiming).responseEnd > 0))
        await context.setOffline(true)
      }
      await press(page, 'Stay here')
      await lock(page).click()
      await press(page, 'Show it with 1 of 5')
      await press(page, 'Finish with these words')
      await finish(page)
      await press(page, 'Try a new round')
      await expect(page).toHaveURL(/round=roof-1&step=draw/)
      await expect(page.getByRole('heading', { name: 'Seat 1 of 5' })).toBeVisible()
      await pick(page, 'Roof hatch')
      await expect(lock(page)).toBeEnabled()
      await context.setOffline(false)
    })
  }

  for (const how of ['Enter', 'touch', 'mouse']) {
    test('Try to peek asks once and offers solo practice by ' + how, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      let rooms = 0
      await page.route('**/api/rooms?made-up', route => {
        rooms++
        return route.fulfill({ status: 503 })
      })
      await page.goto('/peek')
      await walk().twice(page, 'Open a practice room', how)
      await expect(page.getByRole('alert')).toContainText('room')
      await expect(page.getByRole('link', { name: 'Try solo practice' })).toHaveAttribute('href', '/')
      await expect(page.locator('main')).not.toContainText('You saw')
      await fits(page)
      expect(rooms).toBe(1)
    })

    test('habit sheet buttons act once by ' + how, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/habits')
      await page.evaluate(() => {
        window.print = () => { document.body.dataset.printed = (document.body.dataset.printed ?? '') + '1' }
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {
          document.body.dataset.copied = (document.body.dataset.copied ?? '') + '1'
        } } })
      })
      const { twice } = walk()
      const miss = 'Apr 10, 2030, The Moles, Pondside, Round 24'
      await twice(page, miss, how)
      await expect(button(page, miss)).toHaveAttribute('aria-expanded', 'true')
      for (const name of ['Copy habit', 'Opponent sheet', 'Print', 'Copy']) await twice(page, name, how)
      await twice(page, 'Leave out', how)
      await twice(page, 'Put back', how)
      await twice(page, 'Back to map', how)
      await expect(page.locator('body')).toHaveAttribute('data-printed', '1')
      await expect(page.locator('body')).toHaveAttribute('data-copied', '11')
      await expect(button(page, 'Opponent sheet')).toBeFocused()
      await twice(page, 'Only the misses', how)
      await expect(button(page, 'Only the misses')).toHaveAttribute('aria-pressed', 'true')
      await twice(page, 'Feb 10, 2030, 7 of 12 rounds', how)
      await expect(page.locator('[data-match="early M2"] button').first()).toBeFocused()
      await twice(page, 'Both', how)
      await expect(page.getByRole('region', { name: 'Both teams' })).toBeVisible()
      for (const name of ['Later', 'First', 'More filters', 'Fewer filters', 'Them']) await twice(page, name, how)
      await expect(button(page, 'Them')).toHaveAttribute('aria-pressed', 'true')
      await page.locator('#hb-old').click()
      const note = page.getByRole('form', { name: 'Check an old note' })
      await note.getByRole('textbox').fill('Teapots courtyard defence no turret')
      await twice(page, 'Check this note', how)
      await note.getByLabel('Near').selectOption('Bakery door')
      await twice(page, 'Check menu choices', how)
      await expect(note.locator('[data-note]')).toContainText('Still true.')
      await twice(page, 'Us', how)
      await twice(page, 'Copy', how)
      await expect(page.locator('body')).toHaveAttribute('data-copied', '111')
      await page.getByText('All our habits (2)', { exact: true }).click()
      await twice(page, 'Cyber cage, Courtyard, attack', how)
      await twice(page, 'Nanoswarm, Courtyard, attack', how)
    })

    test('weapon windows act once by ' + how, async ({ page }) => {
      await page.goto('/habits?team=Teapots&map=courtyard&side=defence&ability=Operator')
      const { twice } = walk()
      await twice(page, '20 to 40 s', how)
      await twice(page, 'Both', how, page.getByRole('group', { name: 'Holder positions' }).getByRole('button', { name: 'Both' }))
      await twice(page, '0 to 20 s', how)
    })

    test('play modes and seat buttons act once by ' + how, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const { twice } = walk()
      await page.goto('/together')
      for (const mode of ['Show coach and player side by side', 'Pass the laptop']) {
        await twice(page, mode, how)
        await expect(button(page, mode)).toHaveAttribute('aria-pressed', 'true')
      }
      await page.getByLabel('One sentence for tomorrow').fill('Wait here.')
      await press(page, /Lock the words/)
      await press(page, 'Stay here')
      await lock(page).click()
      await sayWhy(page, 'Wait')
      await twice(page, 'Take seat 2', how)
      await expect(button(page, 'Seat 1 taken')).toBeDisabled()
      await expect(button(page, 'Seat 2')).toHaveAttribute('aria-pressed', 'true')

      await page.goto('/table?example')
      await twice(page, 'Said again', how)
      await expect(button(page, 'Said again')).toHaveAttribute('aria-pressed', 'true')
      await twice(page, 'First try', how)
      await expect(button(page, 'First try')).toHaveAttribute('aria-pressed', 'true')
      await twice(page, 'Plan your own', how)
      await expect(page).toHaveURL('/table')
      for (let seat = 1; seat <= 5; seat++) await page.getByLabel('Seat ' + seat + ' destination').selectOption('Stay here')
      await twice(page, 'Open table', how)
      for (let seat = 1; seat <= 5; seat++) {
        const name = 'Follow ' + seat
        await twice(page, name, how)
        await expect(button(page, name)).toHaveAttribute('aria-pressed', 'true')
      }
    })
  }
  // Solo and the room are two tests, because each one takes most of a minute with the pauses between presses.
  for (const how of ['Enter', 'touch', 'mouse']) for (const where of ['solo', 'the room']) {
    test('every button in ' + where + ' acts once by ' + how, async ({ context, page }) => {
      test.setTimeout(90_000)
      await context.addInitScript(() => {
        window.print = () => { document.body.dataset.printed = (document.body.dataset.printed ?? '') + '1' }
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {
          document.body.dataset.copied = (document.body.dataset.copied ?? '') + '1'
        } } })
      })
      const solo = walk()
      const room = walk()
      const twice = (p: Page, name: string) => (p === page ? solo : room).twice(p, name, how)
      const play = async (p: Page) => {
        if (p === page || p === coach) {
          await twice(p, 'What happened in this round')
          await expect(button(p, 'What happened in this round')).toHaveAttribute('aria-pressed', 'true')
          await expect(p.getByRole('slider', { name: 'Round time' })).toBeVisible()
        }
        await twice(p, 'Where the player stood')
        await expect(button(p, 'Where the player stood')).toHaveAttribute('aria-pressed', 'true')
        await twice(p, 'Play it back')
        await twice(p, 'Play')
        const sound = button(p, 'Sound')
        await expect(sound).toHaveAttribute('aria-pressed', 'false')
        await sound.evaluate(node => {
          node.dataset.changes = ''
          new MutationObserver(records => { node.dataset.changes += '1'.repeat(records.length) })
            .observe(node, { attributeFilter: ['aria-pressed'] })
        })
        await twice(p, 'Sound')
        await expect(sound).toHaveAttribute('aria-pressed', 'true')
        await expect(sound).toHaveAttribute('data-changes', '1')
        await twice(p, 'Pause')
        const slider = p.getByLabel(/^Second/)
        await slider.fill('0')
        await slider.press('ArrowRight')
        await slider.press('ArrowRight')
        await expect(slider).toHaveValue('1')
        await slider.fill((await slider.getAttribute('max'))!)
        await twice(p, 'Play again')
        await twice(p, 'Show all arrows')
      }
      const correct = async (p: Page) => {
        await twice(p, 'What if they move it?')
        await expect(p.getByText(/At their other spot/)).toBeVisible()
        await twice(p, 'I read it differently')
        await twice(p, 'Cancel')
        await twice(p, 'I read it differently')
        await p.locator('label.choice', { hasText: 'Nobody' }).click()
        await twice(p, 'Use my reading')
        await expect(p.getByText('The coach read it this way.')).toBeVisible()
        await twice(p, 'Use our reading')
        await expect(p.getByText('The coach read it this way.')).toHaveCount(0)
      }
      const card = async (p: Page, restart: string) => {
        await twice(p, 'Go back')
        await twice(p, 'Finish with these words')
        const open = p.getByLabel(/Leave this open/)
        if (await open.isVisible()) await open.check()
        await twice(p, 'Make the card')
        await twice(p, 'Save this card')
        for (const mark of ['Saw it', 'Did not see it', 'Could not tell']) {
          await twice(p, mark)
          await expect(button(p, mark)).toHaveAttribute('aria-pressed', 'true')
        }
        for (const job of ['Done', 'Partly', 'Not done']) {
          await twice(p, job)
          await expect(button(p, job)).toHaveAttribute('aria-pressed', 'true')
        }
        await twice(p, 'Print it')
        await twice(p, 'Copy for team chat')
        await expect(p.locator('body')).toHaveAttribute('data-printed', '1')
        if (where === 'solo') await twice(p, 'Copy a link to this round')
        await expect(p.locator('body')).toHaveAttribute('data-copied', where === 'solo' ? '11' : '1')
        const saved = p.waitForEvent('download')
        await twice(p, 'Save as picture')
        expect((await saved).suggestedFilename()).toMatch(/\.png$/)
        if (where === 'solo') {
          await twice(p, 'Delete card')
          await expect(button(p, 'Save this card')).toBeVisible()
          await twice(p, 'Try a new round')
          await expect(lock(p)).toBeDisabled()
          await p.goBack()
        }
        await twice(p, restart)
      }
      if (where === 'solo') {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.goto('/')
        await twice(page, 'Menu')
        await expect(page.getByRole('dialog')).toBeVisible()
        await twice(page, 'Close')
        await expect(page.getByRole('dialog')).toHaveCount(0) // the menu slides shut first
        await twice(page, 'Pause the small moves')
        await twice(page, 'Play the small moves')
        for (const name of ['Play the example', 'Pause', 'Resume', 'Close']) await twice(page, name)
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await page.emulateMedia({ reducedMotion: 'reduce' })
        for (const name of ['Play the example', 'Try it yourself']) await twice(page, name)
        await expect(page.locator('.main-button')).toBeFocused()
        for (const expanded of ['true', 'false']) {
          await twice(page, 'Change the round')
          await expect(button(page, 'Change the round')).toHaveAttribute('aria-expanded', expanded)
        }
        await twice(page, 'Use my words')
        await page.getByLabel('Your sentence').fill('Watch the corner.')
        await twice(page, 'Draw what you would do')
        for (let n = 1; n <= 5; n++) {
          await expect(page.getByRole('heading', { name: 'Seat ' + n + ' of 5' })).toBeVisible()
          if (n > 1) {
            await twice(page, 'Show it with ' + (n - 1) + ' of 5')
            await expect(page.locator('[data-arrow]')).toHaveCount(n - 1)
            await page.goBack()
            await expect(page.getByRole('heading', { name: 'Seat ' + n + ' of 5' })).toBeVisible()
          }
          if (n === 1) {
            await pick(page, 'The corner')
            await page.getByText('Edit the route').click()
            const x = page.getByLabel('Across', { exact: true })
            const y = page.getByLabel('Down', { exact: true })
            const end = [await x.inputValue(), await y.inputValue()] as const
            const points = page.getByText(/^Current points\./)
            const count = async () => (await points.innerText()).match(/ across,/g)?.length ?? 0
            const before = await count()
            expect(before).toBeGreaterThan(1)
            await twice(page, 'Undo point')
            expect(await count()).toBe(before - 1)
            await x.fill(end[0])
            await y.fill(end[1])
            await twice(page, 'Add point')
            expect(await count()).toBe(before)
            await page.getByText('Edit the route').click()
          }
          await twice(page, 'Stay here')
          await expect(button(page, 'Stay here')).toHaveAttribute('aria-pressed', 'true')
          await twice(page, 'Lock my arrow')
        }
        await twice(page, 'Skip')
        for (const basis of ['I chose this', 'I took it this way']) {
          await expect(page.locator('[data-arrow]')).toHaveCount(5)
          await page.goBack() // to the last pad, which still holds its answer
          await twice(page, 'Lock my arrow')
          await page.getByRole('heading', { name: /Which word/ }).waitFor()
          for (const word of await page.locator('button.word').allTextContents()) await twice(page, word)
          const choice = basis === 'I chose this' ? 'Sure' : 'Guessing'
          await twice(page, choice)
          await expect(button(page, choice)).toHaveAttribute('aria-pressed', 'true')
          await twice(page, basis)
          await expect(page.locator('[data-said]')).toContainText('1 of 5 was ' + choice.toLowerCase())
        }
        await play(page)
        await correct(page)
        await twice(page, 'Change the words')
        await twice(page, 'Try it on a similar round')
        await twice(page, 'Stay here')
        await twice(page, 'Lock my arrow')
        await twice(page, 'Show it with 1 of 5')
        await twice(page, 'Put both side by side')
        await twice(page, 'Step 1 s')
        await expect(page.getByLabel('Round time')).toHaveValue('1')
        await twice(page, 'Change the words again')
        await expect(page.getByLabel('New sentence')).toBeVisible()
        await page.goBack()
        await twice(page, 'Finish with these words')
        await card(page, 'Another team')
        solo.check(32)
        return
      }

      let asked = 0
      await context.route('**/api/rooms', route => { asked++; return route.fulfill({ status: 200, body: '' }) })
      const { coach, players, big, all, faults } = await openTabs(context, { seats: 4 })
      const fifth = await context.newPage()
      watch(fifth, faults)
      all.push(fifth)
      players.push(fifth)
      for (const p of all) await p.emulateMedia({ reducedMotion: 'reduce' })
      await fifth.goto('/play')
      await fifth.getByLabel(/Type the code/).fill(await coach.locator('.doors li').nth(4).locator('.door-code').innerText())
      await twice(fifth, 'Take my seat')
      await expect(big!.getByText('5 of 5 are here.')).toBeVisible()
      if (await button(coach, 'Menu').isVisible()) {
        await twice(coach, 'Menu')
        await twice(coach, 'Close')
      }
      await coach.getByText('First session guide', { exact: true }).click()
      await twice(coach, 'Print guide')
      await expect(coach.locator('body')).toHaveAttribute('data-printed', '1')
      await coach.evaluate(() => { delete document.body.dataset.printed })
      // Two presses ask for one room, and the five who joined this one stay.
      const before = asked
      await twice(coach, 'Try again')
      await expect(coach.getByText('The live room did not open.')).toBeVisible()
      expect(asked).toBe(before + 1)
      await expect(coach.locator('.doors .door-taken')).toHaveCount(5)
      await twice(coach, 'Write the sentence')
      await twice(coach, 'Change habit')
      await twice(coach, 'Write the sentence')
      await twice(coach, 'Use an example')
      await coach.getByLabel('One sentence for tomorrow').fill('Watch the corner.')
      await twice(coach, 'Lock the words and send them')
      for (const [i, p] of players.entries()) {
        await twice(p, 'Stay here')
        await twice(p, 'Lock my arrow')
        await p.getByRole('heading', { name: /Which word/ }).waitFor()
        for (const word of await p.locator('button.word').allTextContents()) await twice(p, word)
        await twice(p, i % 2 ? 'Sure' : 'Guessing')
        await twice(p, i % 2 ? 'I chose this' : 'I took it this way')
        await twice(p, 'They stay')
        await twice(p, i % 2 ? 'Skip' : 'Keep my guess')
        await expect(p.getByRole('heading', { name: 'Locked in', exact: true })).toBeVisible()
      }
      await twice(coach, 'Show all five')
      await expect(big!.locator('[data-arrow]')).toHaveCount(5)
      await expect(big!.locator('[data-said]')).toContainText('3 of 5 were guessing.')
      await twice(players[0]!, 'Show it on this phone')
      for (const p of [players[0]!, big!, coach]) await play(p)
      await correct(coach)
      await twice(coach, 'I read it differently')
      await coach.getByLabel('One seat', { exact: true }).check()
      await coach.getByRole('radio', { name: 'Seat 1', exact: true }).check()
      await twice(coach, 'Use my reading')
      await twice(coach, 'Write the last line')
      await twice(coach, 'Go back')
      await twice(coach, 'Use our reading')
      for (const label of ['Change the words', 'Change the words again']) {
        await twice(coach, label)
        await twice(coach, 'Try it on a similar round')
        for (const p of players) {
          await twice(p, 'Stay here')
          await twice(p, 'Lock my arrow')
        }
        await twice(coach, 'Show all five')
        await twice(coach, 'Put both side by side')
        await twice(coach, 'Step 1 s')
        await expect(coach.getByLabel('Round time')).toHaveValue('1')
      }
      await twice(coach, 'Finish with these words')
      await card(coach, 'Open a new room')
      await expect(coach.locator('.doors')).toBeVisible()
      await coach.getByText('Saved cards', { exact: true }).click()
      await coach.locator('[data-saved-card] summary').click()
      await twice(coach, 'Copy for team chat')
      await twice(coach, 'Delete card')
      await expect(coach.locator('[data-saved-card]')).toHaveCount(0)
      expect(faults).toEqual([])
      for (const p of all) await p.close()
      room.check(28)
    })
  }
})
