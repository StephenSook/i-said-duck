// The look checks on their own. One worker, because a timing taken beside another browser says nothing.
import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

export default defineConfig({ ...base, testIgnore: [], testMatch: 'look-rules.spec.ts', fullyParallel: false, workers: 1 })
