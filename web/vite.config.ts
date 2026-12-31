import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

import season from '../content/made-up/season/habits.json' with { type: 'json' }
import choices from '../content/made-up/season/choices.json' with { type: 'json' }
import roof from '../content/made-up/season/rooftops.json' with { type: 'json' }
import { sample } from './src/sample.ts'
import { clipListing } from './src/source/clips.ts'
import { examplesFor } from './src/source/examples.ts'
import { readerReport } from '../scripts/count_reader.ts'
import { judgeGuide, publicTests } from '../scripts/judges.ts'
import { buildId, buildPage } from './build-id.ts'
import { offline } from './offline.ts'
import { siteTags } from './site.ts'
import { peekScreenResult } from './e2e/peek-screens.ts'
import { madeUpHabitResult } from './src/habits/held.ts'
import { leakCounts } from './src/judges/leaks.ts'

// These two servers have no live rooms. They say so without an error, and the coach's page opens a practice room.
const answer = (_request: unknown, response: ServerResponse) => { response.statusCode = 204; response.end() }
const noLiveRooms: Plugin = {
  name: 'no-live-rooms',
  configureServer: (server) => { server.middlewares.use('/api/rooms', answer) },
  configurePreviewServer: (server) => { server.middlewares.use('/api/rooms', answer) },
}

export default defineConfig(({ command, isPreview }) => {
  const playable = [...sample.scenes, ...roof.scenes].map(s => s.habitId)
  const picks = examplesFor(season, [...sample.habits, ...season.habits], playable, true)
  if (picks.secondHabit !== choices.secondHabit) throw Error('Rebuild season/choices.json with made_up_page.py.')
  const status = isPreview ? null : spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' })
  const id = buildId(command === 'build' ? process.env.BUILD_ID : undefined, status?.status === 0 ? status.stdout : null)
  const { text, guesses } = readerReport()
  // Keep only the round index in the page. The walks are a separate, optional download.
  const clips = resolve(import.meta.dirname, '../content/made-up/season/clips.json')
  const index = existsSync(clips) ? clipListing(JSON.parse(readFileSync(clips, 'utf8'))) : null
  const leaks = leakCounts(readFileSync(resolve(import.meta.dirname, '../server/plants/README.md'), 'utf8'))
  const checkReader: Plugin = {
    name: 'check-reader-count',
    generateBundle(_, bundle) {
      const found = Object.values(bundle).some((part) => part.type === 'chunk' && part.code.includes(text) && part.code.includes(guesses))
      if (!found) throw Error('/how does not match pnpm reader:count')
      for (const file of ['docs/METHOD.md', 'AI_SHOWCASE.md', 'JUDGES.md', 'docs/facts.json']) {
        const source = readFileSync(resolve(import.meta.dirname, '..', file), 'utf8')
        if (!source.includes(guesses)) throw Error(`${file} does not match pnpm reader:count: ${guesses}`)
      }
    },
  }

  return {
    plugins: [react(), tailwind(), noLiveRooms, checkReader, buildPage(id), offline, {
      name: 'share-page',
      transformIndexHtml: () => siteTags(readFileSync(new URL('./site.json', import.meta.url), 'utf8')),
    }, {
      // The build gives the first page a tiny script of its own, and it is only asked for when the big ones are there. On a slow phone that is one more wait.
      name: 'first-page-at-once',
      transformIndexHtml: (_html, { bundle }) => Object.values(bundle ?? {})
        .filter((part) => part.type === 'chunk' && part.isDynamicEntry && part.facadeModuleId?.endsWith('/routes/Solo.tsx'))
        .map(({ fileName }) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: '/' + fileName }, injectTo: 'head' as const })),
    }],
    define: {
      __BUILD_ID__: JSON.stringify(id),
      __CLIP_INDEX__: JSON.stringify(index),
      __MAP_HABITS__: JSON.stringify(season.habits.map(h => h.id)),
      __MADE_UP_HABIT_RESULT__: JSON.stringify(madeUpHabitResult()),
      __MARKED_READER_RESULT__: JSON.stringify(text),
      __READER_GUESSES__: JSON.stringify(guesses),
      __PEEK_SCREEN_RESULT__: JSON.stringify(peekScreenResult()),
      __JUDGE_GUIDE__: JSON.stringify(judgeGuide()),
      __LEAK_COUNTS__: JSON.stringify(leaks),
      __TEST_TABLE__: JSON.stringify(publicTests()),
    },
    build: {
      target: 'es2023',
      // Without the extra script an old browser still loads every file, one step later.
      modulePreload: { polyfill: false },
      // Keep the first page together so a slow phone does not queue its imports in batches.
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: 'Solo', test: /\/(routes\/Solo|ui\/Broken)\.tsx$/, priority: 2 },
        { name: 'Figures', test: /\/art\/Figures\.tsx$/, priority: 1 },
        // Each small file of its own adds a name to the lists that every page reads first.
        { name: 'clipSource', test: /\/source\/(clipSource|bundledClips|clips|matchEnd)\.ts$/ },
        { name: 'maps', test: /\/(OtherMaps|recordingMaps|maps)\.tsx?$/ },
        { name: 'Pad', test: /\/(draw\/(DrawPad|Why)|local\/(recorded|fingerprint)|ui\/Seats)\.tsx?$/ },
      ] } } },
    },
  }
})
