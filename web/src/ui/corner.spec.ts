// Run against the built site with pnpm exec playwright test web/src/ui/corner.spec.ts
import { expect, test } from '@playwright/test'

test.use({ baseURL: 'http://127.0.0.1:' + (process.env.E2E_PORT ?? '4391') })

for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1366, 768]] as const) {
  test('the home mark keeps its place and works by keyboard at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const path of ['/how', '/story', '/habits']) {
      await page.goto(path)
      const home = page.getByRole('link', { name: 'I Said Duck, first page' })
      await expect(home).toHaveAttribute('href', '/')
      await page.evaluate(() => document.fonts.ready)
      const layout = () => home.evaluate(link => [
        link.getBoundingClientRect().left, link.clientHeight, document.querySelector('main')!.getBoundingClientRect().top + scrollY,
        document.documentElement.scrollWidth,
      ])
      const before = await layout()
      expect(before[3]).toBe(width)
      const mark = home.locator('svg')
      const size = () => mark.evaluate(svg => svg.getBoundingClientRect().width)
      const full = await size()
      await page.evaluate(() => scrollTo(0, 4))
      await expect(home.locator('span')).toHaveCSS('opacity', '0')
      await expect(home).toBeInViewport({ ratio: 1 })
      expect(await home.evaluate(link => {
        const { x, y, width, height } = link.getBoundingClientRect()
        return [width, height, link.contains(document.elementFromPoint(x + width / 2, y + height / 2))]
      })).toEqual([48, 48, true])
      expect(await layout()).toEqual(before)
      expect(await size()).toBeLessThan(full)
      expect(await home.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
      await page.evaluate(() => scrollTo(0, 120))
      await expect(home).not.toBeInViewport()
      expect(await layout()).toEqual(before)
      await page.keyboard.press('Home')
      await expect(home.locator('span')).toHaveCSS('opacity', '1')
      expect(await size()).toBe(full)
      await home.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL('/')
    }
  })
}

test('only visible figures move and the same pause follows a visit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  await page.goto('/how')
  const main = page.locator('main')
  const loops = () => main.evaluate(el => el.getAnimations({ subtree: true })
    .filter(a => a.effect?.getTiming().iterations === Infinity).map(a => a.playState))
  await expect.poll(loops).toContain('running')
  await page.getByRole('button', { name: 'Pause the small moves' }).press('Enter')
  await expect.poll(loops).toContain('paused')
  await page.locator('footer').scrollIntoViewIfNeeded()
  await expect(page.locator('.how-art').first().locator('[data-live]')).toHaveCount(0)
  await page.goto('/story')
  await expect.poll(loops).toContain('paused')
  expect(await loops()).not.toContain('running')
  await page.getByRole('button', { name: 'Play the small moves' }).press('Enter')
  await expect.poll(loops).toContain('running')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(loops).toEqual([])
})

test('the title keeps ink above and below each inner space', async ({ page }) => {
  await page.goto('/how')
  await page.locator('h1').waitFor()
  const gaps = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 180
    const pen = canvas.getContext('2d', { willReadFrequently: true })!
    pen.scale(1, 1.35)
    const rows = []
    for (const cap of [48, 88]) {
      pen.font = (cap / 0.972) + 'px Title'
      if (!(await document.fonts.load(pen.font)).length) throw Error('Missing title font')
      for (const letter of 'aegsBR86') {
        pen.clearRect(0, 0, 180, 180)
        pen.fillText(letter, 16, 96)
        const pixels = pen.getImageData(0, 0, 180, 180).data
        const ink = (x: number, y: number) => pixels[(180 * y + x) * 4 + 3]! >= 128
        const axis = Array.from({ length: 180 }, (_, i) => i)
        const cols = axis.filter(x => axis.some(y => ink(x, y)))
        const mid = Math.floor((cols[0]! + cols.at(-1)! + 1) / 2)
        const strokes = axis.map(y => ink(mid, y) ? '#' : ' ').join('').trim()
        rows.push({ cap, letter, spaces: strokes.match(/ +/g)?.map(run => run.length) ?? [] })
      }
    }
    return rows
  })
  for (const row of gaps) expect(row.spaces, JSON.stringify(row)).toHaveLength('aegsB8'.includes(row.letter) ? 2 : 1)
})
