import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- read the first pad without a browser
import { afterEach, expect, it, vi } from 'vitest'
import { madeUp } from '../content.ts'
import { ABILITIES } from '../ground.ts'
import { practice } from '../local/courtyard.ts'
import { newRoom, viewFor } from '../local/room.ts'
import { ourTurret } from '../us.ts'
import { DrawPad } from './DrawPad.tsx'

vi.mock('../ui/motion.ts', () => ({ useStill: () => true }))
afterEach(() => vi.unstubAllGlobals())

it('gives the size, reach and middle of the spot without listing its corners', () => {
  const view = viewFor(1, { ...newRoom(madeUp), phase: 'drawing' })
  if (view.phase !== 'drawing') throw Error(view.phase)
  const html = renderToStaticMarkup(<DrawPad world={madeUp.world} round={view.round} seat={1}
    places={[]} roundEndsAt={view.round.roundEndsAt} abilities={ABILITIES} fault={null} onLock={vi.fn()} />)
  const help = html.split('Edit the route</summary>')[1]!.split('class="sr-only"')[0]!
  expect(help).toContain('76 metres across and 52 down')
  expect(help).toContain('36.1 to 43.5 across and 15.6 to 23 down')
  expect(help).toContain('39.8 across, 19.3 down')
  expect(help).not.toContain('runs through')
})

it('the still drag starts at each player, with no answer, and never teaches a guess', () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  for (const content of [madeUp, practice(ourTurret)]) for (const { scene } of content.scenes) {
    const room = newRoom(content, { sceneId: scene.id })
    const view = viewFor(1, { ...room, phase: 'drawing' })
    if (view.phase !== 'drawing') throw Error(view.phase)
    for (const { seat, x, y } of scene.players) {
      if (!seat) continue
      const pad = (guess: boolean) => renderToStaticMarkup(<DrawPad world={content.world} round={view.round}
        seat={seat} places={[]} roundEndsAt={view.round.roundEndsAt} abilities={ABILITIES} fault={null} onLock={vi.fn()} guess={guess} />)
      const html = pad(false)
      expect(html).toContain('data-finger')
      expect(html).toContain(`d="M${x} ${y}L`)
      expect(html).toMatch(/Drag where you go<\/p><svg/)
      expect(html).toMatch(/Place<\/span><select aria-label="No drawing\? Choose a place"[^<]*.*?<\/select><\/label><button [^>]*>Stay here<\/button>/)
      expect(html.indexOf('data-finger')).toBeLessThan(html.indexOf('data-dot="You"'))
      expect(html.match(/data-dot="(.*?)"/)?.[1]).toBe('You')
      expect(html).toContain('like a drone')
      expect(html).not.toContain('data-arrow=')
      expect(pad(true)).not.toMatch(/data-finger|Drag where you go/)
    }
  }
})
