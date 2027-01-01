// These names are also the captions. A missing picture at either width fails the walk.
export const seats = [1, 2, 3, 4, 5]
const turns = (round: string) => seats.map(n => round + ' seat ' + n)

export const list: Record<string, string[]> = {
  '/': [
    'Pondside', 'Navigation', 'Example', 'Own words', 'Empty sentence', 'Big text',
    ...turns('First'), 'Refused arrow', 'Edit route', 'First reveal', 'Plan details', 'Player positions', 'Replay', 'Coach reading',
    'New words', ...turns('Next'), 'Next reveal', 'Compare', 'Last line', 'Card', 'Print', 'Sentences',
    'Rooftops', 'Roof drawing', 'One answer', 'Courtyard', 'Ready', 'Nobody moved', 'Courtyard table',
  ],
  '/together': [
    'Pass the laptop', 'Pass drawing', 'Pass reason', 'Pass word', 'Pass guess', 'Pass locked',
    'Pass again', 'Give to coach', 'Pass reveal',
    'Side by side', ...turns('Shared'), 'Shared reveal', 'Shared rewrite',
    ...turns('Retry'), 'Shared retry result', 'Shared compare', 'Shared last line', 'Shared card', 'Shared print',
  ],
  '/coach': ['Opening', 'Empty room', 'Coach lobby', 'Coach writes', 'Seat codes', 'Rejected words', 'Coach waits', 'All locked',
    'Coach reveal', 'Coach rewrite', 'Coach retry', 'Coach compare', 'Coach last line', 'Coach card', 'Coach print', 'Missing room'],
  '/play': ['Join seat', 'Bad code', 'Player lobby', 'Player draws', 'Offline arrow', 'Reason', 'Guess', 'Locked',
    'Look up', 'Player reveal', 'Player waits', 'Player line', 'Seat missing'],
  '/screen': ['Join screen', 'Empty screen', 'Screen lobby', 'Screen waits', 'Screen drawing', 'Screen reveal', 'Screen line', 'Screen missing'],
  '/saved': ['Missing session', 'Opening session', 'Session error', 'Choose seat', 'Visitor draws', 'Saved answers',
    'Try again', 'Retry drawing', 'Retry compare'],
  '/habits': ['Loading', 'Slow', 'Error', 'Offline', 'Habit map', 'Filters', 'Later matches', 'Round details',
    'Counts table', 'How counted', 'Our habits', 'Weapon', 'Never', 'Unrecorded', 'Unsearched', 'Spread',
    'Empty', 'One round', 'Many rounds', 'Too few rounds', 'Long name', 'Big labels'],
  '/table': ['Choose paths', 'Paths filled', 'Open table', 'Follow seat', 'No round'],
  '/look/kit': ['Motion kit', 'Kit 2', 'Kit 3', 'Kit 4', 'Sky', 'Details'],
  '/story': ['Story', 'Story 2', 'Story 3', 'Story 4'],
  '/how': ['How it works', 'Test details'],
  '/peek': ['Try to peek'],
  '/cheat': ['Try to cheat'],
  '/judges': ['Judges'],
  '/privacy': ['Privacy'],
  '/missing': ['Not found'],
}

export const missing = (seen: Set<string>) => Object.values(list).flat().filter(name => !seen.has(name))

export function contactSheets(width: number, seen: Set<string>) {
  const names = Object.values(list).flat()
  const sheets = []
  const sheet = width < 768 ? 6 : 9
  for (let i = 0; i < names.length; i += sheet) {
    const cards = names.slice(i, i + sheet).map(name => {
      if (!/^[a-zA-Z0-9 ]+$/.test(name)) throw Error('Unsafe picture name ' + name)
      const picture = seen.has(name)
        ? `<a href="${name}.png"><img src="${name}.png" alt="Open ${name}"></a>`
        : `<strong>Missing ${name}</strong>`
      return `<figure>${picture}<figcaption>${name}</figcaption></figure>`
    })
    sheets.push(`<section><h2>Made-up practice, ${width} px / Sheet ${sheets.length + 1}</h2>${cards.join('')}</section>`)
  }
  return sheets
}
