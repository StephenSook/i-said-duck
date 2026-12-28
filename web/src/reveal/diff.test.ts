import { describe, expect, it } from 'vitest'
import { closest } from '../local/words.ts'
import { changeLine, changes, diffWords } from './diff.ts'

const show = (a: string, b: string) => diffWords(a, b).map((p) => (p.is === 'same' ? p.text : p.is === 'gone' ? `-${p.text}` : `+${p.text}`)).join(' ')
const OLD = 'Somebody clear the alarm box before we go in.'

describe('diffWords', () => {
  it('strikes out the old words and marks the new ones', () => {
    expect(show(OLD, 'Seat 2, clear the alarm box before we go in.')).toBe('-Somebody +Seat +2, clear the alarm box before we go in.')
  })
  it('capitals, commas and full stops are not a change', () => {
    expect(changes(diffWords(OLD, 'somebody clear the alarm box, before we go in'))).toBe(0)
    expect(changeLine(diffWords(OLD, OLD))).toBe('Same words as before.')
  })
  it('counts one change, or says there was more than one', () => {
    expect(changeLine(diffWords(OLD, 'Seat 2, clear the alarm box before we go in.'))).toBe('One thing changed.')
    expect(changeLine(diffWords(OLD, 'Somebody clear the alarm box in the first five seconds.'))).toBe('One thing changed.')
    expect(changeLine(diffWords(OLD, 'Seat 2, clear the alarm box in the first five seconds.'))).toContain('more than one thing')
  })
  it('a sentence with hardly a word left is not one change', () => {
    expect(changeLine(diffWords(OLD, 'Seat 2, drone the corner at five seconds, then all go left.'))).toContain('more than one thing')
    expect(changeLine(diffWords(OLD, 'Wait for me.'))).toContain('more than one thing')
    expect(changeLine(diffWords('Clear it.', 'Drone it.'))).toBe('One thing changed.')
  })
  it('works with an empty side', () => {
    expect(show('', 'Go now')).toBe('+Go +now')
    expect(show('Go now', '')).toBe('-Go -now')
  })
})

describe('closest', () => {
  const recorded = [{ wording: OLD }, { wording: 'Seat 2 goes around it.' }]
  it('finds the recorded sentence that is nearly the same', () => expect(closest('Somebody clear the alarm box first.', recorded)?.wording).toBe(OLD))
  it('offers the closest sentence even when few words match', () => {
    expect(closest('Smoke the long gate and wait.', recorded)).toBe(recorded[0])
    expect(closest('', recorded)).toBeNull()
    expect(closest('Rush mid now', recorded)).toBeNull() // shares no word with either sentence
    expect(closest(OLD, [])).toBeNull()
  })
})
