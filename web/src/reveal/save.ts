// Draws the last line as a picture, in the browser, with nothing but a canvas.
import { ourTurret, perspective } from '../us.ts'
import type { Card, Shown } from '@duck/contracts'
import { WALL } from '../map/MapView.tsx'
import { curveOf } from '../map/curve.ts'
import type { World } from '../map/route.ts'
import { sourceWords, type Source } from '../ui/source.ts'
import { dates, share } from '../ui/words.ts'

const WIDE = 1200
const EDGE = 72
const [INK, PAPER, TEAM, SKY] = ['#0a1a33', '#f4f1e6', '#0067b8', '#00aeef']
const TAG = 52 // the height a source tag takes, with the room under it

export async function drawCard(world: World, title: string, line: string, card: Card, shown: Shown, alone = false): Promise<HTMLCanvasElement> {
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
  const tag = (source: Source, top: number) => {
    font(26, 700)
    g.fillStyle = SKY
    g.beginPath(); g.arc(EDGE + 8, top + 20, 8, 0, Math.PI * 2); g.fill()
    g.fillStyle = INK
    g.fillText(sourceWords(source), EDGE + 28, top + 29)
  }
  font(44, 900)
  const width = WIDE - EDGE * 2
  const said = wrap(line, width)
  if (shown.habit.id === ourTurret) said.push(...wrap(perspective(alone) + ' Courtyard, near Bakery door.', width))
  const scale = (WIDE - EDGE * 2) / world.size.w
  const mapTop = 190 + said.length * 56 + TAG
  const mapTall = world.size.h * scale
  canvas.width = WIDE
  canvas.height = Math.round(mapTop + mapTall + 260 + TAG)

  g.fillStyle = '#fff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = INK
  g.font = '64px Title, Impact, sans-serif'
  g.fillText(title.toUpperCase(), EDGE, 120, WIDE - EDGE * 2)
  const counted: Source = { from: 'counted', madeUp: shown.scene.madeUp }
  tag(shown.habit.state === 'dead' ? counted : { from: 'answered', by: alone ? 'you' : 'team' }, 148)
  font(44, 900)
  said.forEach((row, i) => g.fillText(row, EDGE, 196 + TAG + i * 56))

  g.save()
  g.translate(EDGE, mapTop)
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
  for (const a of shown.answers) if (!a.hold) { trace(curveOf(a.path, world, shown.notes.spot).points); g.stroke() }
  g.textAlign = 'center'
  g.font = '900 2.2px Nunito, system-ui, sans-serif'
  for (const p of shown.scene.players) if (p.seat) {
    g.fillStyle = TEAM
    g.beginPath(); g.arc(p.x, p.y, 1.9, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#fff'
    g.fillText(String(p.seat), p.x, p.y + 0.8)
  }
  g.restore()

  tag(counted, mapTop + mapTall + 16)
  font(30)
  ;([['Before', card.early], ['After', card.later], ['Other teams', card.others]] as const).forEach(([name, c], i) => {
    g.fillText(`${name}: ${share(c)}, ${dates(c)}`, EDGE, mapTop + mapTall + TAG + 60 + i * 46)
  })
  font(26, 700)
  g.fillText(`${shown.scene.madeUp ? 'Made-up teams on a made-up map. ' : ''}For the day before, not for the match.`, EDGE, mapTop + mapTall + TAG + 214)
  return canvas
}

export async function savePicture(...args: Parameters<typeof drawCard>): Promise<boolean> {
  const canvas = await drawCard(...args)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  if (!blob) return false
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'last-line.png'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  return true
}
