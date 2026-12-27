import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { madeUpHabitResult } from './src/habits/held.ts'

export default defineConfig({
  plugins: [react(), tailwind()],
  define: { __MADE_UP_HABIT_RESULT__: JSON.stringify(madeUpHabitResult()) },
  build: { target: 'es2023' },
})
