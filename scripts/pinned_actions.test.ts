import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const folder = new URL('../.github/workflows/', import.meta.url)

// A tag such as v4 can be moved to other code. A commit cannot.
it('every action in every workflow is held to one commit', () => {
  const uses = readdirSync(folder).filter((name) => /\.ya?ml$/.test(name))
    .flatMap((name) => readFileSync(new URL(name, folder), 'utf8').split('\n').filter((line) => /^\s*(- )?uses:/.test(line)).map((line) => `${name}: ${line.trim()}`))
  expect(uses.length).toBeGreaterThan(20)
  expect(uses.filter((line) => !/uses: (\.\/|[\w./-]+@[0-9a-f]{40} # v\d)/.test(line))).toEqual([])
})
