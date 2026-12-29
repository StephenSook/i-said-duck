import { selected } from './source/index.ts'

// Only the bundled example has the separate Courtyard practice.
export const ourTurret = selected ? undefined : 'teapots-courtyard-defence-turret'
export const attack = 'Attackers against our turret'
export function perspective(alone: boolean, answers = 5) {
  if (!alone) return attack + '. Take turns in five seats.'
  return attack + (answers === 5 ? '. All five are you.' : '.')
}
