import { access, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { chromium } from '@playwright/test'
import { options, outside, runAll, sizes, withSite } from './kit.ts'
import { film } from './movie.ts'

async function localSite() {
  const root = resolve(import.meta.dirname, '../..')
  await access(join(root, 'dist/index.html')).catch(() => { throw Error('Run pnpm build first.') })
  const { preview } = await import('vite')
  return preview({ root, configFile: false, preview: { host: '127.0.0.1', port: 0 } })
}

const { list, base, out, selected } = options(process.argv.slice(2))
if (list) {
  for (const part of selected) console.log(part.name)
} else {
  const folder = outside(out)
  await mkdir(folder, { recursive: true })
  const run = await mkdtemp(join(outside(folder), 'film-'))
  console.log('Takes in ' + run)
  await withSite(base, async url => {
    // Without this the browser records at the page's own size, and the picture is stretched afterwards.
    const browser = await chromium.launch({ args: ['--force-device-scale-factor=' + sizes[0].deviceScaleFactor] })
    try {
      const totals = await runAll(selected, (part, size) => film(browser, url, run, part, size))
      for (const [width, seconds] of Object.entries(totals)) {
        console.log(`${width} wide: ${seconds.toFixed(2)} s of footage`)
        if (seconds >= 180) console.warn('These takes together exceed the film budget. Choose shorter continuous sections.')
      }
    } finally {
      await browser.close()
    }
  }, localSite)
}
