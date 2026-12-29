import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vitest/config'
import shared from '../vitest.config.ts'

// An editor runs one test from the nearest folder with settings. Without this file it reads vite.config.ts,
// which builds the site, and older Node versions stop there. Tests open files from the top folder, so start there.
const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)

export default mergeConfig(shared, { root })
