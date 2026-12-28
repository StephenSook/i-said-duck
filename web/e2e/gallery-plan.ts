export const pictures = [
  { file: '01-job.png', title: 'Five arrows.\nNobody has\nthe job.', screens: ['before'], art: 'hero-wire',
    caption: '"Somebody clear the alarm box before we go in." Five arrows show five plans. Nobody clears the box.' },
  { file: '02-words.png', title: 'Name a seat.', screens: ['change', 'after'], art: 'coach',
    caption: 'The coach changes "Somebody" to "Seat 2". In this round, seat 2 has the job.' },
  { file: '03-draw.png', title: 'Draw your\narrow.', screens: ['draw'], art: 'player',
    caption: 'Seat 1 draws a path on a phone, starting at the dot marked You.' },
  { file: '04-rounds.png', title: 'Who took the job?', screens: ['before', 'after'], art: 'five-heads',
    caption: 'Two similar rounds side by side. Nobody has the job in the first. Seat 2 has it in the second.' },
  { file: '05-seats.png', title: 'Where did each seat go?', screens: ['first', 'second'], art: 'five-heads',
    caption: 'Follow each seat across two rounds. Seat 2 goes to the top stairs first, then takes a new path to the corner and uses a drone.' },
  { file: '06-steps.png', title: 'How it works', screens: ['before'], art: 'five-heads',
    caption: 'The coach writes a sentence. Five arrows stay hidden until one reader checks them together. The coach sees the result and tries new words.' },
] as const

export type Screen = typeof pictures[number]['screens'][number]
export type Box = { name: string; x: number; y: number; width: number; height: number; screen?: boolean }

export function checkBoxes(boxes: Box[], width: number, height: number, screens: readonly Screen[]) {
  const seen = boxes.filter(b => b.screen && b.width > 0 && b.height > 0).map(b => b.name)
  if (seen.join(' ') !== screens.join(' ')) throw Error(`Missing screen. Wanted ${screens.join(' ')}, saw ${seen.join(' ')}`)
  for (const [i, a] of boxes.entries()) {
    if (a.x < 0 || a.y < 0 || a.x + a.width > width || a.y + a.height > height)
      throw Error('Cut off: ' + a.name)
    for (const b of boxes.slice(0, i)) {
      if (Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
          Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1)
        throw Error(`Overlap: ${a.name} and ${b.name}`)
    }
  }
}
