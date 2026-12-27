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
      expect(html).toContain('Drag where you go')
      expect(html).toContain('like a drone')
      expect(html).not.toContain('data-arrow=')
      expect(pad(true)).not.toMatch(/data-finger|Drag where you go/)
    }
  }
})
