import { build, preview } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import source from '../../../content/made-up/habits.json' with { type: 'json' }

export const names = ['Jo', 'Aleksandra Wisniewska-Kowalczyk', '김하늘']
export const counts = [0, 1, 1284]

function fixture() {
  const habits = counts.map((rounds, i) => {
    const h = structuredClone(source.habits[i] ?? source.habits[0]!)
    const hits = Math.min(1, rounds)
    return {
      ...h,
      id: 'example' + i,
      team: names[i],
      early: { ...h.early, hits, rounds, series: hits },
      later: { ...h.later, hits: 0, rounds: 0, series: 0 },
      cells: [],
      state: 'unclear',
      range: [0, 1],
      boxes: Array.from({ length: rounds }, (_, k) => ({ ...h.boxes[0], hit: k === 0 })),
    }
  })
  return JSON.stringify({ madeUp: true, habits })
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
