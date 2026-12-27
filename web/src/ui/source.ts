// Where a fact on a page came from: counted, drawn or answered. There is no fourth one, and no guess.
export type Source =
  | { from: 'counted'; madeUp: boolean }   // madeUp comes from the data the count was made from
  | { from: 'drawn' }                      // maps, walls, places and the routes we drew
  | { from: 'answered'; by: 'you' | 'team' }   // you = one person fills every seat

export function sourceWords(source: Source): string {
  if (source.from === 'counted' && typeof source.madeUp === 'boolean') return source.madeUp ? 'Counted in made-up rounds' : 'Counted in matches'
  if (source.from === 'drawn') return 'Drawn by us'
  if (source.from === 'answered' && source.by === 'you') return 'Answered by you'
  if (source.from === 'answered' && source.by === 'team') return 'Answered by your team'
  throw new Error('This fact has no known source.')
}
