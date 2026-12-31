// Draws cards and comparisons, in the browser, with nothing but a canvas.
import { ourTurret, perspective } from '../us.ts'
import { finalLine, newPlan } from '../local/lines.ts'
import type { Card, Shown } from '@duck/contracts'
import { arrowShape, isShort, shortShape, WALL } from '../map/MapView.tsx'
import { seatLabels } from '../map/place.ts'
import { curveOf } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { answerSource, sourceWords, type Source } from '../ui/source.ts'
import { share } from '../ui/words.ts'
import { cardCaption, countPlans, doneMeans, feelLine, habitCounts, lineSource, type CardRecording } from './say.ts'

const WIDE = 1200
const EDGE = 72
const [INK, PAPER, TEAM, SKY] = ['#0a1a33', '#f4f1e6', '#0067b8', '#00aeef']
const LETTER = 2.2 // the seat number, in map units
const TAG = 52 // the height a source tag takes, with the room under it

async function paper() {
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')!
  const font = (px: number, weight = 800) => { g.font = `${weight} ${px}px Nunito, system-ui, sans-serif` }
  const wide = (text: string) => g.measureText(text).width
  /** One word longer than a line is cut into pieces that fit. */
  const cut = (word: string, room: number): string[] => {
    if (wide(word) <= room) return [word]
    let n = word.length - 1
    while (n > 1 && wide(word.slice(0, n)) > room) n--
    return [word.slice(0, n), ...cut(word.slice(n), room)]
  }
  const wrap = (text: string, room: number) => text.split(' ').flatMap((word) => cut(word, room)).reduce<string[]>((rows, word) => {
    const last = rows.at(-1)!
    if (last && wide(`${last} ${word}`) > room) rows.push(word)
    else rows[rows.length - 1] = last ? `${last} ${word}` : word
    return rows
  }, [''])
  const size = (width: number, height: number) => {
    canvas.width = width
    canvas.height = Math.round(height)
    g.fillStyle = '#fff'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.fillStyle = INK
  }
  return { canvas, g, font, wrap, size }
}

export async function drawCard(world: World, title: string, line: string, card: Card, shown: Shown, alone = false, sawBefore?: boolean, recording?: CardRecording, example = false): Promise<HTMLCanvasElement> {
  const { canvas, g, font, wrap, size } = await paper()
  const tag = (source: Source, top: number) => {
    font(26, 700)
    g.fillStyle = SKY
    g.beginPath(); g.arc(EDGE + 8, top + 20, 8, 0, Math.PI * 2); g.fill()
    g.fillStyle = INK
    g.fillText(example && source.from === 'answered' ? 'Example answers' : sourceWords(source), EDGE + 28, top + 29)
  }
  font(44, 900)
  const width = WIDE - EDGE * 2
  const said = wrap(line, width)
  if (shown.habit.id === ourTurret) said.push(...wrap(perspective(alone, shown.answers.length) + ' Courtyard, near Bakery door.', width))
  font(26, 700)
  const group = example ? [] : cardCaption(shown, alone, sawBefore, recording, line).split('\n').flatMap(row => wrap(row, width))
  const done = doneMeans(shown, world, card)
  if (done) group.unshift(...wrap(done, width))
  const scale = (WIDE - EDGE * 2) / world.size.w
  const gone = shown.habit.state === 'dead' && !newPlan(card)
  const plan = gone && !card.leftOpen ? wrap('The plan was: ' + finalLine(card), width) : []
  const planTop = 190 + said.length * 56 + group.length * 36 + TAG
  const mapTop = planTop + (gone ? TAG : 0) + plan.length * 36
  const mapTall = world.size.h * scale
  size(WIDE, mapTop + mapTall + 260 + TAG)
  font(26, 900)
  g.fillText('I Said Duck', EDGE, 46)
  g.font = '64px Title, Impact, sans-serif'
  g.fillText(title.toUpperCase(), EDGE, 120, WIDE - EDGE * 2)
  const counted: Source = { from: 'counted', madeUp: shown.scene.madeUp }
  tag(lineSource(shown, alone, card), 148)
  font(44, 900)
  said.forEach((row, i) => g.fillText(row, EDGE, 196 + TAG + i * 56))

  font(26, 700)
  group.forEach((row, i) => g.fillText(row, EDGE, 180 + TAG + said.length * 56 + i * 36))
  if (gone) tag(answerSource(alone, shown.answers.length), planTop)
  plan.forEach((row, i) => g.fillText(row, EDGE, planTop + TAG + 18 + i * 36))

  drawMap(g, world, shown, EDGE, mapTop, scale)
  tag(counted, mapTop + mapTall + 16)
  font(26)
  habitCounts(shown.habit, card).forEach(([name, what, c, period], i) => {
    g.fillText(`${name}: ${what && what + ' in '}${share(c)}, ${period}`, EDGE, mapTop + mapTall + TAG + 60 + i * 46, width)
  })
  font(26, 700)
  g.fillText(`${shown.scene.madeUp ? 'Made-up teams, map and counts. ' : ''}For the day before, not for the match.`, EDGE, mapTop + mapTall + TAG + 214)
  return canvas
}

function drawMap(g: CanvasRenderingContext2D, world: World, shown: Shown, x: number, y: number, scale: number) {
  g.save()
  g.translate(x, y)
  g.scale(scale, scale)
  g.lineJoin = g.lineCap = 'round'
  const trace = (points: { x: number; y: number }[]) => { g.beginPath(); points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))) }
  g.fillStyle = PAPER
  g.fillRect(0, 0, world.size.w, world.size.h)
  g.fillStyle = WALL
  for (const wall of world.walls) { trace(wall); g.fill() }
  g.strokeStyle = INK
  g.lineWidth = 0.6
  trace(shown.notes.spot); g.closePath(); g.stroke()
  g.strokeStyle = TEAM
  g.lineWidth = 0.9
  g.lineCap = 'butt' // a round end would reach past the point where the player stops
  const labels = seatLabels(shown.scene.players, LETTER, world.size)
  const arrows = shown.answers.filter((a) => !a.hold && a.path.length > 1).map((a) => ({ ...arrowShape(a.path, curveOf(a.path, world, shown.notes.spot), 1, undefined, world.walls), short: !labels.has(a.seat) && isShort(a.path, String(a.seat), false, LETTER) ? shortShape(a.path[0]!, a.path, LETTER) : null, seat: a.seat }))
  for (const a of arrows) { trace(a.under); g.stroke() }
  // Somebody who stays put gets a ring, as on the page.
  for (const a of shown.answers) if (a.hold && a.path[0]) { g.beginPath(); g.arc(a.path[0].x, a.path[0].y, 3, 0, Math.PI * 2); g.stroke() }
  g.lineWidth = 0.25
  for (const start of shown.scene.players) {
    const label = start.seat && labels.get(start.seat)
    if (label) {
      trace([start, label]); g.stroke()
      g.fillStyle = TEAM
      g.beginPath(); g.arc(start.x, start.y, 0.35, 0, Math.PI * 2); g.fill()
    }
  }
  g.textAlign = 'center'
  g.font = `900 ${LETTER}px Nunito, system-ui, sans-serif`
  for (const p of shown.scene.players) if (p.seat) {
    const answered = shown.answers.some(a => a.seat === p.seat)
    g.fillStyle = answered ? TEAM : '#fff'
    const at = labels.get(p.seat) ?? p
    g.beginPath(); g.arc(at.x, at.y, 1.9, 0, Math.PI * 2); g.fill()
    if (!answered) {
      g.save()
      g.setLineDash([1.1, 0.8])
      g.lineWidth = 0.5
      g.stroke()
      g.restore()
    }
    g.fillStyle = answered ? '#fff' : TEAM
    const { x, y } = arrows.find((a) => a.seat === p.seat)?.short?.number ?? { x: at.x, y: at.y + 0.8 }
    g.fillText(String(p.seat), x, y)
  }
  // Heads go on last. A stop inside the dot is a white tick, and the number has moved aside for it, as on the page.
  for (const { tip, turn, short, ...whole } of arrows) {
    const { long, half } = short ?? whole
    g.save()
    g.translate(tip.x, tip.y)
    g.rotate(turn)
    trace(short?.inside ? short.tick : [{ x: -long, y: -half }, { x: 0, y: 0 }, { x: -long, y: half }])
    g.closePath()
    g.strokeStyle = short?.inside ? TEAM : PAPER
    g.lineWidth = short?.inside ? LETTER * 0.12 : 0.7
    g.stroke()
    g.fillStyle = short?.inside ? '#fff' : TEAM
    g.fill()
    g.restore()
  }
  g.restore()
}

type Comparison = {
  panels: { floor: World; shown: Shown; title: string; facts: string; date: string }[]
  change: string
  note: string
}

export async function drawComparison({ panels, change, note }: Comparison, stack: boolean) {
  const { canvas, g, font, wrap, size } = await paper()
  const gap = 40
  const column = 800
  const width = stack ? column : (column + gap) * panels.length - gap
  const boxes = panels.map(({ floor, shown, title, facts, date }) => {
    font(36, 900)
    const words = wrap(`"${shown.wording}"`, column)
    font(30, 700)
    const source = sourceWords({ from: 'counted', madeUp: shown.scene.madeUp })
    const details = [feelLine(shown), [date, facts].filter(Boolean).join('. '), source].filter(Boolean).flatMap(line => wrap(line, column))
    const scale = column / floor.size.w
    return { floor, shown, title, words, details, scale, height: floor.size.h * scale }
  })
  const most = Math.max(...boxes.map(b => b.words.length))
  let bottom = gap
  const layout = boxes.map((box, i) => {
    const x = gap + (stack ? 0 : i * (column + gap))
    const top = stack ? bottom : gap
    const map = top + 72 + (stack ? box.words.length : most) * 46
    const count = map + box.height + 52
    bottom = Math.max(bottom, count + box.details.length * 39 + 64)
    return { ...box, x, top, map, count }
  })
  font(38, 900)
  const result = wrap(change, width)
  font(32, 700)
  const footer = wrap(note, width)
  const end = bottom + result.length * 48 + 12
  size(width + gap * 2, end + footer.length * 42 + gap)

  for (const { floor, shown, title, words, details, scale, x, top, map, count } of layout) {
    g.fillStyle = TEAM
    font(32, 900)
    g.fillText(title, x, top + 30)
    g.fillStyle = INK
    font(36, 900)
    words.forEach((line, i) => g.fillText(line, x, top + 82 + i * 46))
    drawMap(g, floor, shown, x, map, scale)
    font(36, 900)
    g.fillText(countPlans(shown.reading), x, count)
    font(30, 700)
    details.forEach((line, i) => g.fillText(line, x, count + 44 + i * 39))
  }
  g.fillStyle = PAPER
  g.fillRect(0, bottom - 20, canvas.width, canvas.height - bottom + 20)
  g.fillStyle = INK
  font(38, 900)
  result.forEach((line, i) => g.fillText(line, gap, bottom + 36 + i * 48))
  font(32, 700)
  footer.forEach((line, i) => g.fillText(line, gap, end + 32 + i * 42))
  return canvas
}

/** The map and the team are in the name, so two cards never look like the same file. */
export function pictureName(world: Pick<World, 'name'>, team: string): string {
  const words = `${world.name} ${team}`.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return `last-line-${[...words].slice(0, 60).join('').replace(/-+$/, '') || 'card'}.png`
}

export const downloadNotice = (name: string) => `Asked your browser to download ${name}.`

export async function savePicture(picture: Promise<HTMLCanvasElement>, name: string, failure = 'Not saved. Try again.') {
  try {
    const canvas = await picture
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
    if (!blob) return failure
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
    return downloadNotice(name)
  } catch { return failure }
}
