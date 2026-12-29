import { describe, expect, it } from 'vitest'
import { check } from './check_test_routes.ts'

describe('test routes', () => {
  it('names an untracked browser spec in web/src that no runner reads', () => {
    expect(check(['web/src/injected.spec.ts'])).toContain(
      'web/src/injected.spec.ts: Put browser tests in web/e2e because no runner takes this file.',
    )
  })

  it.each(['web/e2e/test_orphan.py', 'web/e2e/OrphanTests.swift', 'web/e2e/OrphanTest.kt'])('does not take %s for a browser test', file => {
    expect(check([file]).find(line => line.startsWith(file + ':'))).toContain('no runner takes this file')
  })

  it('fails when the file list is too short to trust', () => {
    expect(check([])).toContain('Found 0 test files. At least 100 are needed.')
  })

  it.each([
    ['web/src/ui/corner.test.ts', 'Vitest (root)'],
    ['server/test/room.test.ts', 'Vitest (server)'],
    ['apps/ios/scripts/phone-copy.test.mjs', 'node --test (package.json, test)'],
    ['web/e2e/live.spec.ts', 'Playwright (web/playwright.config.ts, LIVE=1)'],
    ['web/e2e/look-rules.spec.ts', 'Playwright (web/playwright.look.config.ts)'],
    ['data-build/tests/test_answers.py', 'pytest'],
    ['apps/ios/Packages/DuckKit/Tests/DuckKitTests/ArrowShapeTests.swift', 'Swift package (apps/ios/Packages/DuckKit/Package.swift)'],
    ['apps/ios/UITests/ExampleTests.swift', 'Xcode UI tests (apps/ios/project.yml)'],
    ['apps/android/room/src/test/kotlin/com/stephensookra/isaidduck/room/WordsTest.kt', 'Gradle (room)'],
  ])('reads the runner config for %s', (file, runner) => {
    expect(check([file]).find(line => line.startsWith(file + ':'))).toContain(runner)
  })
})