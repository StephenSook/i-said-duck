import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { PLANTS } from '../server/plants/list.ts'

// A planted fault changes one line of our code. When that line moves, the fault stops with an error and checks nothing.
// This does not plant or catch anything. It only says at once, and by name, which faults need a new line in server/plants/list.ts.
it('every planted fault still fits the code it changes', () => {
  const lost: string[] = []
  for (const { id, edits = [], add } of PLANTS) {
    const files = new Map<string, string>()
    for (const [file, find, put] of edits) {
      const text = files.get(file) ?? readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
      const times = text.split(find).length - 1
      if (times !== 1) lost.push(`${id}: its line is in ${file} ${times} times, not once`)
      if (find === put) lost.push(`${id}: it changes nothing in ${file}`)
      files.set(file, text.replace(find, () => put))
    }
    if (!edits.length && !add) lost.push(`${id}: it plants nothing`)
    if (add && existsSync(add[0])) lost.push(`${id}: ${add[0]} is there already`)
  }
  expect(lost).toEqual([])
})
it('no two planted faults share a name', () => {
  expect(new Set(PLANTS.map(({ id }) => id)).size).toBe(PLANTS.length)
})
