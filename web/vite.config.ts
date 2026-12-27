import { spawnSync } from 'node:child_process'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { markedReaderResult } from '../reader/cases/score.ts'
import { buildId } from './build-id.ts'
import { peekScreenResult } from './e2e/peek-screens.ts'
import { madeUpHabitResult } from './src/habits/held.ts'

export default defineConfig(({ command, isPreview }) => {
  const status = isPreview ? null : spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' })
  const id = buildId(command === 'build' ? process.env.BUILD_ID : undefined, status?.status === 0 ? status.stdout : null)

  return {
    plugins: [react(), tailwind()],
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
