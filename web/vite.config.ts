import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { markedReaderResult } from '../reader/cases/score.ts'
import { peekScreenResult } from './e2e/peek-screens.ts'
import { madeUpHabitResult } from './src/habits/held.ts'

export default defineConfig({
  plugins: [react(), tailwind()],
  define: {
    __MADE_UP_HABIT_RESULT__: JSON.stringify(madeUpHabitResult()),
    __MARKED_READER_RESULT__: JSON.stringify(markedReaderResult()),
    __PEEK_SCREEN_RESULT__: JSON.stringify(peekScreenResult()),
  },
  build: {
    target: 'es2023',
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [
          { name: 'Solo', test: /\/routes\/Solo\.tsx$/, priority: 3 },
          { name: 'Figures', test: /\/art\/Figures\.tsx$/, priority: 2 },
          { name: 'Steps', test: /\/routes\/Steps\.tsx$/, priority: 1 },
        ] },
      },
    },
  },
})
