import { isDeepStrictEqual } from 'node:util'
import roomFile from '../server/rounds/made-up.json' with { type: 'json' }
import { MADE_UP } from '../server/src/rounds.ts'
import { recordings, released } from '../web/src/local/recordingMaps.ts'
import { sample, type PracticeRecord, type RecordedSession, type SavedArrows } from '../web/src/content.ts'
import rows from '../web/src/source/recorded-answers.json' with { type: 'json' }

export function checkReleases(scenes: PracticeRecord[], rooms: PracticeRecord[]) {
  for (const { scene, habitId } of scenes) {
    // A released round shows its habit, which is the answer to every other round of that habit.
    if (rooms.some(r => r.habitId === habitId)) throw Error(`Take the whole habit ${habitId} out of the room rounds. Its answer is public now.`)
    const copy = rooms.find(r => r.scene.id === scene.id ||
      (r.scene.map === scene.map && isDeepStrictEqual(r.scene.players, scene.players)))
    if (copy) throw Error(`Take ${copy.scene.id} out of the room rounds. Its answers are public now.`)
  }
}

if (process.argv[1] === import.meta.filename) {
  checkReleases(released.scenes, [...roomFile.scenes as unknown as PracticeRecord[], ...MADE_UP.scenes])
  if (rows.length !== recordings.recorded.length) throw Error('The recording files disagree.')
  const used = new Set((rows as (RecordedSession | SavedArrows)[]).flatMap(r => 'rounds' in r ? r.rounds.map(t => t.scene) : []))
  released.scenes.forEach((r, i) => {
    if (!used.has(i + sample.scenes.length) || !r.scene.madeUp || r.use !== 'solo')
      throw Error('Release a made-up round only with its recording.')
  })
  console.log(`Checked ${released.scenes.length} released rounds against ${MADE_UP.scenes.length} room rounds.`)
}
