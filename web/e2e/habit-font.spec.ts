import { expect, test } from '@playwright/test'
import { everyView } from '../src/habits/count.ts'
import { shipped } from '../src/habits/testing.ts'

const data = shipped()
const weaponView = everyView(data).find(view => {
  const query = new URLSearchParams(view)
  return data.weapons.some(row => row.team === query.get('team') && row.map === query.get('map') &&
    row.side === query.get('side') && row.weapon === query.get('ability'))
})!

test('JetBrains Mono is only on habit numbers, not on the first page', async ({ page }) => {
  await page.goto('/')
  const firstPageHasFont = await page.evaluate(() => [...document.styleSheets].some(sheet => {
    try {
      return [...sheet.cssRules].some(rule => rule.type === CSSRule.FONT_FACE_RULE && /jetbrains[- ]mono/i.test(rule.cssText))
    } catch {
      return false
    }
  }))
  expect(firstPageHasFont).toBe(false)

  await page.goto('/habits?habit=lanterns-courtyard-defence-trapwire')
  const count = page.locator('.hb-big').first()
  await expect(count).toBeVisible()
  const used = await count.evaluate(async element => {
    const loaded = await document.fonts.load('800 16px "JetBrains Mono"', '0123456789')
    const text = element.querySelector('s') ?? [...element.childNodes].find(node =>
      node.nodeType === Node.TEXT_NODE && node.textContent?.trim())!
    const range = document.createRange()
    range.selectNodeContents(text)
    const lines = [...range.getClientRects()]
    const box = element.getBoundingClientRect()
    return {
      family: getComputedStyle(element).fontFamily,
      loaded: loaded.some(face => face.family === 'JetBrains Mono' && face.status === 'loaded'),
      oneLine: lines.length === 1,
      fits: lines.every(line => line.left >= box.left - 0.5 && line.right <= box.right + 0.5),
    }
  })
  expect(used.family).toContain('"JetBrains Mono"')
  expect(used.loaded).toBe(true)
  expect(used.oneLine).toBe(true)
  expect(used.fits).toBe(true)

  for (const width of [320, 360, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const number = await count.evaluate(element => {
      const text = element.querySelector('s') ?? [...element.childNodes].find(node =>
        node.nodeType === Node.TEXT_NODE && node.textContent?.trim())!
      const range = document.createRange()
      range.selectNodeContents(text)
      const lines = [...range.getClientRects()]
      const box = element.getBoundingClientRect()
      return { lineCount: lines.length, fits: lines.every(line => line.left >= box.left - 0.5 && line.right <= box.right + 0.5) }
    })
    expect(number, `${width}px`).toEqual({ lineCount: 1, fits: true })
  }

  await page.goto(`/habits?${weaponView}`)
  const tableNumber = page.locator('.hb-two .hb-number').first()
  await expect(tableNumber).toBeVisible()
  const tableFont = await tableNumber.evaluate(async element => {
    const loaded = await document.fonts.load('800 16px "JetBrains Mono"', element.textContent ?? '')
    return {
      family: getComputedStyle(element).fontFamily,
      loaded: loaded.some(face => face.family === 'JetBrains Mono' && face.status === 'loaded'),
    }
  })
  expect(tableFont.family).toContain('"JetBrains Mono"')
  expect(tableFont.loaded).toBe(true)
  for (const width of [320, 360, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expect.poll(() => tableNumber.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  }
})