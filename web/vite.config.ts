import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

import { markedReaderResult } from '../reader/cases/score.ts'
import { buildId } from './build-id.ts'
import { siteTags } from './site.ts'
import { peekScreenResult } from './e2e/peek-screens.ts'
import { madeUpHabitResult } from './src/habits/held.ts'

// These two servers have no live rooms. They say so without an error, and the coach's page opens a practice room.
const answer = (_request: unknown, response: ServerResponse) => { response.statusCode = 204; response.end() }
const noLiveRooms: Plugin = {
  name: 'no-live-rooms',
  configureServer: (server) => { server.middlewares.use('/api/rooms', answer) },
  configurePreviewServer: (server) => { server.middlewares.use('/api/rooms', answer) },
}

export default defineConfig(({ command, isPreview }) => {
  const status = isPreview ? null : spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' })
  const id = buildId(command === 'build' ? process.env.BUILD_ID : undefined, status?.status === 0 ? status.stdout : null)

  return {
    plugins: [react(), tailwind(), noLiveRooms, {
      name: 'share-page',
      transformIndexHtml: () => siteTags(readFileSync(new URL('./site.json', import.meta.url), 'utf8')),
    }],
    define: {
      __BUILD_ID__: JSON.stringify(id),
      __MADE_UP_HABIT_RESULT__: JSON.stringify(madeUpHabitResult()),
      __MARKED_READER_RESULT__: JSON.stringify(markedReaderResult()),
      __PEEK_SCREEN_RESULT__: JSON.stringify(peekScreenResult()),
    },
    build: {
      target: 'es2023',
      // Keep the first page together so a slow phone does not queue its imports in batches.
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: 'Solo', test: /\/routes\/Solo\.tsx$/, priority: 2 },
        { name: 'Figures', test: /\/art\/Figures\.tsx$/, priority: 1 },
      ] } } },
    },
  }
})
