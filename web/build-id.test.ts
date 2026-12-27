import { expect, it } from 'vitest'
import { buildId } from './build-id.ts'

const id = 'abcdef012345'

it('uses the id supplied by deploy for a clean build', () => {
  expect(buildId(id, '')).toBe(id)
})

it('marks a plain local build', () => {
  expect(buildId(undefined, '')).toBe(null)
})

it('marks uncommitted changes even if deploy supplied an id', () => {
  expect(buildId(id, ' M web/vite.config.ts')).toBe('dirty')
  expect(buildId(undefined, '?? new-file')).toBe('dirty')
})
