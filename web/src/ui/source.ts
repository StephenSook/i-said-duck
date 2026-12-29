// Where a fact on a page came from: counted, drawn or answered. There is no fourth one, and no guess.
export type Source =
  | { from: 'counted'; madeUp: boolean }   // madeUp comes from the data the count was made from
  | { from: 'drawn' }                      // maps, walls, places and the routes we drew
  | { from: 'answered'; by: 'you' | 'one' | 'seats' | 'coach' | 'none' }   // you = one person fills every seat, one = that person sent you the link

export function sourceWords(source: Source): string {
  if (source.from === 'counted' && typeof source.madeUp === 'boolean') return source.madeUp ? 'Counted in made-up rounds' : 'Counted in matches'
  if (source.from === 'drawn') return 'Drawn by us'
  if (source.from === 'answered' && source.by === 'you') return 'Answered by you'
  if (source.from === 'answered' && source.by === 'one') return 'Answers from one person'
  if (source.from === 'answered' && source.by === 'seats') return 'Answers from seats'
  if (source.from === 'answered' && source.by === 'coach') return 'Written by the coach'
  if (source.from === 'answered' && source.by === 'none') return 'Nobody answered'
  throw new Error('This fact has no known source.')
}

export const answerSource = (alone = false, count?: number): Source => ({ from: 'answered', by: count === 0 ? 'none' : alone ? 'you' : 'seats' })
