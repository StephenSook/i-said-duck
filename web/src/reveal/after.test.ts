import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { sample, type PracticeRecord } from '../content.ts'
import type { After } from '../source/clips.ts'
import { momentsOf, nearLine, positionsAt } from './WhatHappened.tsx'

test('the five made-up walkers never all pass near the spot', () => {
  const read = (file: string) => JSON.parse(readFileSync(new URL(`../../../content/made-up/season/${file}.json`, import.meta.url), 'utf8'))
  const film = read('clips')
  const rounds: PracticeRecord[] = [...sample.scenes, ...read('scenes'), ...read('rooftops').scenes]
  expect(film.madeUp).toBe(true)
  expect(rounds.length).toBeGreaterThan(0)
  for (const { scene, spot } of rounds) expect(nearLine(film.after[scene.id], spot), scene.id).not.toContain('5 of 5')
})

const spot = [{ x: 10, y: 10 }, { x: 10, y: 14 }, { x: 14, y: 14 }, { x: 14, y: 10 }]
function recording(): After {
  return { map: 'Pondside', end: 4, players: ([1, 2, 3, 4, 5] as const).map(seat =>
    ({ seat, track: [[0, 6, 12], [2, 6, 12], [4, 6, 12]] })) }
}

test('counts seats once, including the edge of reach, and finds the earliest sample', () => {
  const film = recording()
  expect(nearLine(film, spot)).toBe('We saw nobody near the spot in these 4 seconds.')
  film.players[0]!.track[2] = [4, 12, 12]
  film.players[3]!.track = [[0, 6, 12], [1.5, 7, 12], [3, 8, 12]]
  expect(nearLine(film, spot)).toBe('We saw 2 of 5 near the spot. The first at 1.5 s.')
  film.players[4]!.track.pop()
  film.players[4]!.track.pop()
  expect(nearLine(film, spot)).toMatch(/^We saw at least 2 of 5/)
})

test('a gap across the ring gives no arrival or dot until the next sample', () => {
  const film = recording()
  film.players[0]!.track = [[0, 6, 12], [4, 18, 12]]
  expect(nearLine(film, spot)).toContain('At least one track has gaps.')
  film.players[1]!.track[2] = [4, 10, 12]
  expect(nearLine(film, spot)).toMatch(/^We saw at least 1 of 5.*4 s/)
  expect(positionsAt(film, 2)).toContainEqual({ seat: 1, x: 6, y: 12 })
  expect(positionsAt(film, 2.1)).toHaveLength(4)
  expect(positionsAt(film, 4)).toContainEqual({ seat: 1, x: 18, y: 12 })
})

test('a full recording plays, and a thin one is a list of its own moments', () => {
  const film = recording()
  expect(momentsOf(film)).toBeNull()
  film.end = 6.1
  expect(momentsOf(film)).toEqual([0, 2, 4])
  film.end = 4
  for (const p of film.players) p.track = [[0, 6, 12], [3.4, 6, 12]]
  expect(momentsOf(film)).toEqual([0, 3.4])
  expect(nearLine(film, spot)).toBe('Nobody was near the spot in these 2 moments.')
})
