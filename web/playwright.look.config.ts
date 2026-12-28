import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

// Keep timing checks on their own. Pictures can run at both widths together.
export default defineConfig({
  ...base, testIgnore: [], fullyParallel: false,
  ...(process.env.PICTURES
    ? { testMatch: ['**/pictures/run.ts', '**/pictures/rules.spec.ts'], outputDir: '../private/pictures', workers: 2 }
    : { testMatch: 'look-rules.spec.ts', workers: 1 }),
})
