import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { before, after } from '../web/src/story/example.ts'

test('both phones play the exact made-up story answers in order', () => {
  const saved = JSON.parse(readFileSync('content/made-up/example.json', 'utf8'))
  expect(saved.madeUp).toBe(true)
  expect(saved.rounds).toHaveLength(2)
  for (const [i, shown] of [before, after].entries()) {
    const round = saved.rounds[i]
    expect(shown.scene.madeUp).toBe(true)
    expect(shown.goals).toEqual([{ who: 'one', how: 'clear-with-ability', grade: 'best' }])
    expect(round.sceneId).toBe(shown.scene.id)
    expect(round.wording).toBe(shown.wording)
    expect(round.answers.map(({ seat, draft }: { seat: number; draft: object }) =>
      ({ ...draft, seat, roundId: round.id }))).toEqual(shown.answers)
  }
})

test.each(['apps/ios/project.yml', 'apps/android/app/build.gradle.kts'])('%s bundles the story file', file => {
  expect(readFileSync(file, 'utf8')).toContain('content/made-up/example.json')
})
