import { expect, test } from '@playwright/test'
import { problems } from './rules.ts'

test('each planted fault spoils its picture', async ({ page }) => {
  const good = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{color:#0a1a33}button{color:inherit;background:white;border:none;height:48px}</style><main>Made up for testing</main>'
  const cover = '<div style="position:absolute;inset:0;background:white"></div>'
  const plants = {
    overflow: '<div style="width:200vw">Wide</div>',
    clipped: '<p style="width:5px;overflow:hidden">Clipped</p>',
    'covered Hidden': '<p style="position:relative">Hidden' + cover.replaceAll('div', 'span') + '</p>',
    'unreachable Press': '<div style="position:relative;margin-top:110vh"><button>Press</button>' + cover + '</div>',
    'text overlap': '<p style="position:absolute">One</p><p style="position:absolute">Two</p>',
    'short Press': '<button style="height:24px">Press</button>',
    'empty table': '<main><canvas></canvas></main>',
    'empty map': '<svg class="map"></svg>',
    'missing map': '',
    undefined: '<p>undefined</p>',
    NaN: '<p>NaN</p>',
    colour: '<p style="color:#123456">Ink</p>',
  }
  await page.setContent(good + '<button>Press</button><main><canvas></canvas></main>')
  await page.locator('canvas').evaluate(e => (e as HTMLCanvasElement).getContext('2d')!.fillRect(0, 0, 100, 100))
  expect(await problems(page, 0)).toEqual([])
  for (const [fault, html] of Object.entries(plants)) {
    await page.setContent(good + html)
    const found = await problems(page, fault === 'missing map' ? 1 : 0)
    expect.soft(found.some(issue => issue.startsWith(fault)), fault + ' in ' + found.join(', ')).toBe(true)
  }
})
