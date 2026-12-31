import { build, preview } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import source from '../../../content/made-up/habits.json' with { type: 'json' }
import type { RoundBox } from '@duck/contracts'
import { countOf } from '../../src/habits/count.ts'

export const names = ['Jo', 'Aleksandra Wisniewska-Kowalczyk', '김하늘']
export const counts = [0, 1, 1284]

function fixture() {
  const habits = counts.map((rounds, i) => {
    const h = structuredClone(source.habits[i] ?? source.habits[0]!)
    const boxes = Array.from({ length: rounds }, (_, k) => ({ ...h.boxes[0], part: 'early', hit: k === 0, roundNumber: k + 1 })) as RoundBox[]
    return {
      ...h,
      id: 'example' + i,
      team: names[i],
      early: countOf(boxes, 'early'),
      later: countOf(boxes, 'later'),
      cells: [],
      state: 'unclear',
      range: [0, 1],
      boxes,
    }
  })
  // The season's other files point at the sample habits, so those stay beside the odd ones.
  return JSON.stringify({ madeUp: true, habits: [...habits, ...source.habits] })
}

// Substitute the JSON before Vite bundles it. Never write into the content tree.
export async function site(unkind = false) {
  const outDir = await mkdtemp(join(tmpdir(), 'duck-'))
  const config = {
    root: 'web',
    logLevel: 'error' as const,
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
  }
  await build({
    ...config,
    plugins: unkind
      ? [
          {
            name: 'made-up',
            enforce: 'pre',
            load(id) {
              if (id.endsWith('/content/made-up/habits.json')) return fixture()
            },
          },
        ]
      : [],
  })
  const server = await preview(config)
  return {
    url: server.resolvedUrls!.local[0]!,
    async close() {
      await server.close()
      await rm(outDir, { recursive: true, force: true })
    },
  }
}
