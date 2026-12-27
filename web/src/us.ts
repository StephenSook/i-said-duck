export const ourTurret = 'teapots-courtyard-defence-turret'
export const attack = 'Attackers against our turret'
export const instruction = 'Clear the turret near Bakery door before going in.'
export function perspective(alone: boolean) {
  return attack + '. ' + (alone ? 'All five are you.' : 'Five players take turns.')
}
