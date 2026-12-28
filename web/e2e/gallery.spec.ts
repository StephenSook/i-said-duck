import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gallery } from './gallery.ts'
import { checkSheet } from './gallery-check.ts'

test('six real pictures and short captions, with room for every word', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'laptop' || browser.browserType().name() !== 'chromium', 'The exporter uses Chromium at its own sizes.')
  const folder = info.outputPath('gallery')
  const screens = ['before', 'change after', 'draw', 'before after', 'first second', 'before']
  let count = 0
  await gallery(browser, baseURL!, folder, async page => {
    const ids = await page.locator('[data-screen]').evaluateAll(all => all.map(e => e.getAttribute('data-screen')).join(' '))
    expect(ids).toBe(screens[count++])
    const title = await page.locator('h1').innerText()
    expect(title.trim().split(/\s+/).length).toBeLessThanOrEqual(7)
    await expect(page.getByText('made-up round', { exact: true })).toBeVisible()
    if (count === 6) {
      await expect(page.locator('li')).toHaveCount(5)
      for (const [css, fault] of [
        ['[data-screen] { display: none !important }', /missing screen/i],
        ['h1 { position: fixed !important; left: -200px }', /cut off/i],
        ['h1 { width: 50px; overflow: hidden }', /cut off/i],
        ['li { position: fixed; top: 100px; left: 30px }', /overlap/i],
        ['li { color: white }', /contrast/i],
      ] as const) {
        const style = await page.addStyleTag({ content: css })
        await expect(checkSheet(page, ['before'])).rejects.toThrow(fault)
        await style.evaluate(e => (e as Element).remove())
      }
    }
  })
  expect(count).toBe(6)
  const manifest = JSON.parse(readFileSync(join(folder, 'captions.json'), 'utf8'))
  expect(manifest.madeUp).toBe(true)
  const files = readdirSync(folder).filter(file => file.endsWith('.png')).sort()
  expect(files).toHaveLength(6)
  expect(manifest.pictures.map((p: { file: string }) => p.file)).toEqual(files)
  for (const { file, caption } of manifest.pictures) {
    expect(caption.trim().length).toBeGreaterThan(0)
    expect(caption.length).toBeLessThanOrEqual(140)
    const png = readFileSync(join(folder, file))
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1800, 1200])
  }
})
