import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  build: {
    target: 'es2023',
    // Keep the first page together so a slow phone does not queue its imports in batches.
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'Solo', test: /routes\/Solo\.tsx$/, priority: 2 },
      { name: 'Steps', test: /routes\/Steps\.tsx$/, priority: 1 },
    ] } } },
  },
})
