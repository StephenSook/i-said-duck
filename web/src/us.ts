import { selected } from './source/index.ts'

// Only the bundled example has the separate Courtyard pair and its custom wording.
export const ourTurret = selected ? undefined : 'teapots-courtyard-defence-turret'
export const attack = 'Attackers against our turret'
export const instruction = 'Clear the turret near Bakery door before going in.'
export function perspective(alone: boolean) {
  return attack + '. ' + (alone ? 'All five are you.' : 'Five players take turns.')
}
