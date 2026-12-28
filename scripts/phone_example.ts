// Run with node --import tsx scripts/phone_example.ts
import { writeFileSync } from 'node:fs'
import { before, after, world } from '../web/src/story/example.ts'

const rounds = [before, after].map(({ id, scene, wording, goals, answers }) => {
  if (!world.madeUp || !scene.madeUp || answers.length !== 5 || goals.length !== 1 ||
      goals[0]?.who !== 'one' || goals[0].how !== 'clear-with-ability') throw Error('Expected the made-up clear example')
  return {
    id, sceneId: scene.id, wording,
    answers: answers.map(({ seat, path, endLevel, leaveAt, stamp }) => ({ seat, draft: { path, endLevel, leaveAt, stamp } })),
  }
})
writeFileSync('content/made-up/example.json', JSON.stringify({ madeUp: true, rounds }) + '\n')
