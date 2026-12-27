import type { Seat } from '@duck/contracts'

export const peekScreens = [1, 2, 3, 4, 5, 'screen'] as const satisfies readonly (Seat | 'screen')[]

export function peekScreenResult(screens: readonly (Seat | 'screen')[] = peekScreens) {
  return `Our tests check ${screens.length} screens for hidden information before the reveal.`
}
