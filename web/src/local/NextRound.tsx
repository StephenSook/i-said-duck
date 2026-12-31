import type { StepProps } from '../routes/Steps.tsx'
import { firstWords } from '../ui/Sentence.tsx'
import { practiceMaps } from './courtyard.ts'
import { goalResult } from './lines.ts'
import { openingFor } from './opening.ts'
import { newRoom, scored, type LocalShown } from './room.ts'

export function nextRound(shown: LocalShown) {
  const { scene, goals } = shown
  if (!shown.answers.length || goals.length !== 1 || goalResult(shown).status !== 'missed') return
  const goal = goals[0]!
  const choices = practiceMaps.flatMap(content => content.scenes.flatMap(record => {
    const sceneId = record.scene.id
    if (record.use !== 'solo' || sceneId === scene.id) return []
    const { pair, goal: opening } = openingFor(sceneId)
    if (opening.how !== goal.how || opening.who !== goal.who) return []
    const habit = content.habits.find(h => h.id === record.habitId)
    if (!habit) return []
    return [{ content, sceneId, goal: opening, wording: pair?.words ?? firstWords(habit) }]
  }))
  return choices.find(c => c.content.world.name !== scene.map) ?? choices[0]
}

export function practise({ content, sceneId, wording, goal }: NonNullable<ReturnType<typeof nextRound>>, passing?: boolean) {
  const room = newRoom(content, { sceneId, revealAfter: 0 })
  room.passing = passing
  const seal = { type: 'seal' as const, roundId: room.now.id, wording, goals: [goal] }
  return { step: { room, side: '' as const }, seal }
}

const missed = {
  'clear-with-ability': 'one person clearing the spot',
  'go-around': 'everyone going around the spot',
  ignore: 'saving abilities at the spot',
}

export function NextRound({ room, tell }: Pick<StepProps, 'room' | 'tell'>) {
  if (!practiceMaps.includes(room.content)) return null
  const next = nextRound(scored(room.shown.at(-1)!, room.recordings?.[room.now.id]))
  if (!next) return null
  const start = () => {
    const { step, seal } = practise(next, room.passing)
    tell('coach', seal, step)
  }
  return <>
    <p className="m-0 w-full">The job was {missed[next.goal.how]}. It did not happen this time. The next round needs it too.</p>
    <button type="button" className="toggle" onClick={start}>Try a new round</button>
  </>
}
