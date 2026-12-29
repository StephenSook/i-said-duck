export type Picks = { secondHabit?: string; ownHabits?: string[] }
export class ExampleError extends Error {}

// The builder stops on a bad choice. The browser ignores just that setting.
export function examplesFor(
  season: { ownTeam?: string; secondHabit?: unknown; ownHabits?: unknown },
  habits: { id: string; team: string }[],
  ready: string[],
  strict: boolean,
): Picks {
  const { secondHabit, ownHabits, ownTeam } = season
  const picks: Picks = {}
  function reject(reason: string) {
    if (strict) throw new ExampleError(reason)
  }
  const known = (id: string) => habits.find(h => h.id === id)
  if (secondHabit !== undefined) {
    if (typeof secondHabit !== 'string') reject('Give one habit id for secondHabit.')
    else if (!known(secondHabit)) reject(`${JSON.stringify(secondHabit)} is an unknown habit.`)
    else if (secondHabit === ready[0]) reject(`${secondHabit} is already the first habit.`)
    else if (!ready.includes(secondHabit)) reject(`${secondHabit} has no playable round.`)
    else picks.secondHabit = secondHabit
  }
  if (ownHabits !== undefined) {
    if (!Array.isArray(ownHabits) || !ownHabits.length || ownHabits.length > 3) {
      reject('Give ownHabits a list of one to three habit ids.')
      return picks
    }
    const list: string[] = []
    for (const id of ownHabits) {
      if (typeof id !== 'string') reject('Use a habit id in the ownHabits list.')
      else if (!known(id)) reject(`${JSON.stringify(id)} is an unknown habit.`)
      else if (list.includes(id) || id === picks.secondHabit) reject(`${id} is named twice.`)
      else if (known(id)?.team !== ownTeam) reject(`${id} does not belong to the team in ownTeam.`)
      else list.push(id)
    }
    if (list.length === ownHabits.length) picks.ownHabits = list
  }
  return picks
}
