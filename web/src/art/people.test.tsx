import type { ReactNode } from 'react'
// eslint-disable-next-line no-restricted-imports -- this is React's own writer, not our room code
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Coach, type CoachPose } from './Coach.tsx'
import { CoachMore } from './CoachMore.tsx'
import { Crowd, Five, Standing } from './Figures.tsx'

const count = (what: ReactNode, part: string) => renderToStaticMarkup(what).split(`data-part="${part}"`).length - 1
const COACH: CoachPose[] = ['says', 'listens', 'rewrites']
const drawn = (pose: CoachPose) => pose === 'says' ? <Coach /> : <CoachMore pose={pose} />
const people = [
  ...COACH.map((pose) => ({ name: `coach ${pose}`, art: drawn(pose) })),
  ...(['waits', 'draws', 'sees'] as const).flatMap((doing) => ([1, 2, 3, 4, 5] as const).map((seat) => ({ name: `seat ${seat} ${doing}`, art: <Standing seat={seat} doing={doing} /> }))),
]

it('everyone is drawn three ways, in parts that can move', () => {
  expect(people).toHaveLength(18)
  const missing = people.flatMap(({ name, art }) => ['head', 'arm-left', 'arm-right', 'eye'].filter((part) => !count(art, part)).map((part) => `${name}: ${part}`))
  expect(missing).toEqual([])
})
it('the coach holds one wire with five ends, and only while she says the sentence', () => {
  expect(COACH.map((pose) => count(drawn(pose), 'strand'))).toEqual([5, 0, 0])
})
it('there is one duck in the whole cast, and one in the crowd', () => {
  expect(people.reduce((n, { art }) => n + count(art, 'duck'), 0)).toBe(1)
  expect(count(<Crowd />, 'duck')).toBe(1)
})
it('somebody who has not joined is only a shape', () => {
  expect(renderToStaticMarkup(<Five doing="waits" here={[1, 4]} />).match(/data-here="(true|false)"/g)).toEqual(['true', 'false', 'false', 'true', 'false'].map((x) => `data-here="${x}"`))
})

// The skin of each of the six, as in tools/art/kit.py. Nobody is coral, and nobody changes between two drawings.
const SKIN = { coach: '#d08a55', scarf: '#e8ae72', beard: '#f6c7a0', tall: '#a8683f', curls: '#7d4630', grey: '#c98f5e' }
it('everybody keeps one natural skin tone in every drawing', () => {
  const cast = ['scarf', 'beard', 'tall', 'curls', 'grey'] as const
  const worn = (html: string) => Object.entries(SKIN).filter(([, tone]) => html.includes(tone)).map(([who]) => who)
  expect(people.map(({ name, art }) => [name, worn(renderToStaticMarkup(art))])).toEqual(people.map(({ name }) => [name, [name.startsWith('coach') ? 'coach' : cast[Number(name[5]) - 1]]]))
})
it('a drawing has no ids, because the same one can stand on a page twice', () => {
  expect(people.filter(({ art }) => / id="|url\(#|<use/.test(renderToStaticMarkup(art))).map(({ name }) => name)).toEqual([])
})
