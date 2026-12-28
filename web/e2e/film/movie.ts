import { execFileSync } from 'node:child_process'
import { writeFile, rename, rm, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { Browser, Page } from '@playwright/test'
import { watch } from '../help.ts'
import { prepare, type Part } from './parts.ts'
import { snapshot, type Hand } from './hand.ts'
import { pixels, type Size } from './kit.ts'
import { copies, fps, reading, timeFile, verifyMovie, type Cue } from './timing.ts'

export function manifest(counts: number[]) {
  let list = 'ffconcat version 1.0\n', last = ''
  for (const [i, count] of counts.entries()) {
    if (!count) continue
    last = `file ${i}.jpg\noption framerate ${fps}\n`
    list += last + 'duration ' + (count / fps).toFixed(6) + '\n'
  }
  return list + last
}

function encode(dir: string, size: Size, frameCount: number) {
  const { width, height } = pixels(size)
  const cwd = dir
  const file = 'take.mp4'
  const taken = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', '0.jpg'], { cwd, encoding: 'utf8' }).trim()
  if (taken !== width + ',' + height) throw Error(`The browser took ${taken} pictures, not ${width},${height}`)
  execFileSync('ffmpeg', [
    '-nostdin', '-v', 'error', '-xerror', '-f', 'concat', '-safe', '0', '-i', 'frames.txt',
    '-vf', `fps=${fps},scale=${width}:${height}:flags=lanczos`, '-frames:v', String(frameCount),
    '-c:v', 'libx264', '-crf', '15', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file,
  ], { cwd })
  const report = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_streams', '-of', 'json', file,
  ], { cwd, encoding: 'utf8' })
  verifyMovie(JSON.parse(report).streams[0], pixels(size), frameCount)
}

// Chromium's capture follows the largest thing that moves. When that stops, it drops smaller movement for a quarter of a second.
// This cover never stops and fills the picture, so nothing else is dropped. It is too faint to change any pixel.
async function steady(page: Page) {
  await page.evaluate(() => {
    const cover = document.createElement('div')
    cover.id = 'film-steady'
    cover.setAttribute('aria-hidden', 'true')
    cover.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:#000;z-index:2147483647'
    document.documentElement.append(cover)
    cover.animate({ opacity: [0.0002, 0.0008] }, { duration: 1000, iterations: Infinity, direction: 'alternate' })
  })
}

// Include site animations and text changes that happen between presses.
async function observe(page: Page) {
  return page.evaluateHandle(() => {
    const motion: number[][] = []
    let last = 0, bad = ''
    function moved() {
      const at = Date.now()
      if (at - last > 100) motion.push([at, at])
      else motion.at(-1)![1] = at
      last = at
    }
    const observer = new MutationObserver(records => {
      moved()
      for (const change of records) {
        if (change.type === 'attributes') continue
        const text = change.target.textContent ?? ''
        if (/undefined|NaN/.test(text) && /undefined|NaN/.test(document.body.innerText)) bad = 'Bad text during the take: undefined or NaN'
      }
    })
    observer.observe(document.body, { childList: true, characterData: true, attributes: true, subtree: true })
    addEventListener('scroll', moved, true)
    // An eye can have a six-second animation but only move during the blink.
    const previous = new WeakMap<Element, string>()
    function tick() {
      for (const a of document.getAnimations()) {
        if (a.playState !== 'running' || !(a.effect instanceof KeyframeEffect)) continue
        const target = a.effect.target
        if (!target || target.id === 'film-steady') continue
        const r = target.getBoundingClientRect()
        if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || !r.width) continue
        const style = getComputedStyle(target)
        const state = [r.x, r.y, r.width, r.height, style.transform, style.opacity, style.backgroundColor].join(' ')
        if (previous.get(target) !== state) moved()
        previous.set(target, state)
      }
      requestAnimationFrame(tick)
    }
    tick()
    return () => ({ motion, bad })
  })
}

async function record(h: Hand, part: Part, size: Size, dir: string, faults: string[]) {
  const { page, cdp } = h
  const frames: number[] = [], steps: Cue[] = [], motion: number[][] = []
  const writes: Promise<void>[] = []
  await steady(page)
  const observer = await observe(page)
  let ready: () => void
  const first = new Promise<void>(resolve => { ready = resolve })
  const fault = (e: unknown) => { faults.push(String(e)) }
  cdp.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
    const path = join(dir, frames.length + '.jpg')
    frames.push(Number(metadata.timestamp) * 1000)
    writes.push(writeFile(path, data, 'base64').catch(fault))
    writes.push(cdp.send('Page.screencastFrameAck', { sessionId }).then(() => {}, fault))
    ready()
  })
  const { width, height } = pixels(size)
  await cdp.send('Page.startScreencast', {
    format: 'jpeg', quality: 96, everyNthFrame: 1,
    maxWidth: width, maxHeight: height,
  })
  let madeUp = false, before = ''
  const hold = async (name: string, holdMs?: number, started?: number) => {
    const { at, words, madeUp: example } = await snapshot(page)
    if (!words) throw Error('Blank screen at ' + name)
    madeUp ||= example
    // The first picture can be stamped a few ms ahead of the clock, like the last one.
    const early = frames[0]! - at
    if (early > 100) throw Error(`${name} came ${early} ms before the first picture`)
    const from = Math.max(frames[0]!, steps.at(-1)?.at ?? 0)
    steps.push({ name, started: started && Math.max(started, from), at: Math.max(at, from), words })
    await wait(holdMs ?? Math.ceil(reading(before, words) * 1000))
    before = words
  }
  const expected = ['Opening', ...part.steps.map(s => s.name)]
  try {
    const timer = setTimeout(() => ready(), 5000)
    await first
    clearTimeout(timer)
    if (!frames.length) throw Error('Chromium sent no frames')
    await hold('Opening', part.openingMs)
    for (const step of part.steps) {
      const started = Date.now()
      await step.run(h)
      if (step.moving) motion.push([started, Date.now()])
      await hold(step.name, step.holdMs, started)
    }
  } finally {
    await cdp.send('Page.stopScreencast')
    await Promise.all(writes)
  }
  // A picture is stamped with the moment it reaches the screen, which can be a few ms ahead.
  const end = Math.max(Date.now(), frames.at(-1)!)
  const seen = await observer.evaluate(f => f())
  if (seen.bad) faults.push(seen.bad)
  const build = await page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content)
  if (!build) throw Error('Page has no build id')
  const route = new URL(page.url()).pathname
  const log = timeFile({ build, route, madeUp, frames, end, steps, expected, motion: [...motion, ...seen.motion], faults })
  await writeFile(join(dir, 'frames.txt'), manifest(copies(frames, end)))
  return log
}

export async function film(browser: Browser, baseURL: string, out: string, part: Part, size: Size) {
  const name = part.name + '-' + size.viewport.width
  console.log('Filming ' + name)
  const dir = await mkdtemp(join(out, name + '-'))
  const page = await browser.newPage({ baseURL, ...size })
  const faults = watch(page)
  try {
    const h = await prepare(page, part)
    const log = await record(h, part, size, dir, faults)
    await page.close()
    encode(dir, size, log.frameCount)
    await writeFile(join(dir, 'take.json'), JSON.stringify({ name, ...log }, null, 2) + '\n')
    await rename(join(dir, 'take.mp4'), join(out, name + '.mp4'))
    await rename(join(dir, 'take.json'), join(out, name + '.json'))
    console.log(`${name}: ${log.duration.toFixed(2)} s, ${log.frameCount} frames`)
    return log.duration
  } finally {
    if (!page.isClosed()) await page.close()
    await rm(dir, { recursive: true, force: true })
  }
}
