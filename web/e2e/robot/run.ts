import { torture } from './drawing.ts'
import { monkey } from './monkey.ts'
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { site } from './site.ts'
import { prove, reconcile } from './audit.ts'
import { crawl, data } from './crawl.ts'
import known from './known.json' with { type: 'json' }

const short = process.argv.includes('--short')
// One part of the walk, so GitHub can run the four at the same time: pnpm robot --part=phone
const parts = ['laptop', 'phone', 'small-phone', 'play']
const part = process.argv.find((a) => a.startsWith('--part='))?.slice(7)
if (part !== undefined && !parts.includes(part)) throw Error('Say one of these parts: ' + parts.join(', '))
const play = !part || part === 'play'
const start = Date.now()
const found = new Set<string>()
const browser = await chromium.launch({
  executablePath: existsSync(chromium.executablePath()) ? undefined : '/usr/bin/chromium',
})
const sizes = [
  [1366, 768],
  [390, 844],
  [360, 640],
] as const
const walked = part ? sizes.filter((_, i) => parts[i] === part) : short ? sizes.slice(2) : sizes
try {
  await prove(await browser.newPage())
  for (const variant of part === 'play' ? [false] : [false, true]) {
    const app = await site(variant)
    try {
      await Promise.all(
        walked.map(async ([width, height]) => {
          const page = await browser.newPage({
            baseURL: app.url,
            viewport: { width, height },
            hasTouch: true,
            reducedMotion: 'reduce',
          })
          if (variant)
            await page.addInitScript((blocked) => {
              if (blocked) {
                for (const key of ['localStorage', 'sessionStorage'])
                  Object.defineProperty(window, key, {
                    get() {
                      throw new DOMException('Blocked', 'SecurityError')
                    },
                  })
              } else
                Storage.prototype.setItem = () => {
                  throw new DOMException('Full', 'QuotaExceededError')
                }
            }, width === 390)
          page.setDefaultTimeout(3500)
          await page.addInitScript(() => {
            const effect = () => {
              document.body.dataset.effects = String(Number(document.body.dataset.effects ?? 0) + 1)
            }
            window.print = effect
            navigator.clipboard.writeText = async () => effect()
          })
          const report = (msg: string) => {
            const id = width + ' ' + msg
            if (!found.has(id)) console.log(id)
            found.add(id)
          }
          if (variant) await data(page, report)
          else await crawl(page, report, short)
          await page.close()
        }),
      )
      if (!variant && play) {
        const context = await browser.newContext({
          baseURL: app.url,
          viewport: { width: 390, height: 844 },
          hasTouch: true,
        })
        const phone = await context.newPage()
        phone.setDefaultTimeout(4000)
        await torture(phone)
        await context.close()
        await monkey(browser, app.url, short)
      }
    } finally {
      await app.close()
    }
  }
} finally {
  await browser.close()
}
console.log((Date.now() - start) / 1000, 'seconds')
const problems = reconcile(found, known, walked.map(([width]) => width))
if (problems.length) throw Error(problems.join('\n'))
