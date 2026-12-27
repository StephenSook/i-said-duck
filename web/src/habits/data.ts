// The one door for everything the habit map shows. Real numbers come in here later, with the same types.
import answersUrl from '../../../content/made-up/answers.json?url&no-inline'
import mapsUrl from '../../../content/made-up/maps.json?url&no-inline'
import seasonUrl from '../../../content/made-up/season/habits.json?url&no-inline'
import triedUrl from '../../../content/made-up/tried.json?url&no-inline'
import weaponsUrl from '../../../content/made-up/weapons.json?url&no-inline'
import { madeUp } from '../content.ts'
import { join, type Files, type HabitData } from './join.ts'

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const answer = await fetch(url, { signal })
  if (!answer.ok) throw new Error(`The server said ${answer.status}.`)
  return answer.json() as Promise<T>
}

export async function loadHabits(signal?: AbortSignal): Promise<HabitData> {
  const [season, answers, weapons, tried, maps] = await Promise.all([
    get<Files['season']>(seasonUrl, signal), get<Files['answers']>(answersUrl, signal), get<Files['weapons']>(weaponsUrl, signal),
    get<Files['tried']>(triedUrl, signal), get<Files['maps']>(mapsUrl, signal),
  ])
  return join({ pond: madeUp, season, answers, weapons, tried, maps })
}
