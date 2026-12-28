// Playwright also discovers .test.ts files under e2e.
if (process.env.VITEST) {
  const { it, expect } = await import('vitest')
  const { reading, timeFile, copies, verifyMovie, checkText } = await import('./timing.ts')
  const { options, outside, runAll, pixels, sizes, withSite } = await import('./kit.ts')
  const { parts } = await import('./parts.ts')
  const { holds } = await import('../../src/habits/say.ts')
  const { default: madeUp } = await import('../../../content/made-up/habits.json', { with: { type: 'json' } })
  const { default: season } = await import('../../../content/made-up/season/habits.json', { with: { type: 'json' } })

  it('reads only new words, including extra copies of old words', () => {
    expect(reading('the same', 'the same')).toBe(1.5)
    expect(reading('go left', 'Go left. Go left and take the corner!')).toBe(2)
    expect(reading('', 'one two three four five six seven eight nine')).toBe(3)
    expect(reading('', Array.from({ length: 96 }, (_, i) => 'word' + i).join(' '))).toBe(5)
  })

  it('stops nobody at the spot first, and only seat 2 after the new words', async () => {
    const { stroke } = await import('./timing.ts')
    const { inSpot } = await import('@duck/reader')
    const { default: scenes } = await import('../../../content/made-up/scenes.json')
    const there = [false, true].map((again, i) => scenes[i]!.scene.players.flatMap(({ seat, x, y }) => {
      if (!seat) return []
      const path = stroke({ x, y, scale: 1 }, seat, again)
      path.slice(1).forEach((p, j) => expect(p.ms).toBeGreaterThan(path[j]!.ms))
      return inSpot(path.at(-1)!, scenes[i]!.spot) ? [seat] : []
    }))
    expect(there).toEqual([[], [2]])
  })

  it('draws all ten made-up arrows clear of walls at both scales', async () => {
    const { stroke } = await import('./timing.ts')
    const { hitsWall } = await import('../../src/map/route.ts')
    const { default: scenes } = await import('../../../content/made-up/scenes.json')
    const { default: world } = await import('../../../content/made-up/world.json')
    expect(world.madeUp).toBe(true)
    for (const [i, round] of scenes.slice(0, 2).entries()) {
      const players = round.scene.players.filter(p => p.ours)
      expect(players).toHaveLength(5)
      for (const { seat, x, y } of players) for (const scale of [4, 12]) {
        const path = stroke({ x: x * scale, y: y * scale, scale }, seat!, i === 1)
          .map(p => ({ x: p.x / scale, y: p.y / scale }))
        expect(path[0]).toEqual({ x, y })
        expect(path.some((p, j) => j && hitsWall(path[j - 1]!, p, world.walls))).toBe(false)
      }
    }
  })

  const take = {
    build: 'dirty', madeUp: true, route: '/', frames: [1000, 1110, 1360, 1860], end: 2101,
    motion: [[1010, 1360]], faults: [] as string[], expected: ['read', 'press'],
    steps: [{ name: 'read', at: 1010, words: 'The coach says' }, { name: 'press', at: 1370, words: 'Go' }],
  }
  it('writes seconds from the first picture, real gaps and both counts', () => {
    expect(JSON.parse(JSON.stringify(timeFile(take)))).toMatchObject({
      build: 'dirty', route: '/', madeUp: true, fps: 60, frameCount: 67,
      capturedFrames: 4, longestGapMs: 500, longestMovingGapMs: 250,
      steps: [{ name: 'read', seconds: 0.01, words: 'The coach says' }, { name: 'press', seconds: 0.37, words: 'Go' }],
    })
  })
  it('holds each image until the next stamp, even over a long still ending', () => {
    expect(copies([0, 1, 10, 500], 1001)).toEqual([1, 0, 29, 31])
    expect(copies([10], 1510)).toEqual([90])
    expect(copies([10, 260, 510], 1010)).toEqual([15, 15, 30])
  })
  it('rejects a recording that froze before the last press', () => {
    expect(() => timeFile({ ...take, frames: [1000, 1110, 1360] })).toThrow()
  })
  it('rejects missing steps, short takes, bad stamps, motion stalls and console errors', () => {
    for (const patch of [
      { steps: take.steps.slice(1) }, { steps: [] }, { end: 1999 }, { frames: [] },
      { frames: [1000, NaN] }, { frames: [1000, 900] }, { build: '' },
      { motion: [[1360, 1611]] }, { frames: [1000], motion: [[1800, 2100]] },
      { faults: ['console error'] },
    ]) expect(() => timeFile({ ...take, ...patch })).toThrow()
    expect(() => checkText('cost NaN')).toThrow()
    expect(() => checkText('undefined')).toThrow()
    checkText('All five are you')
  })
  it('checks the encoded stream for duration, resolution, frame rate and truncation', () => {
    const stream = { width: 2560, height: 1440, duration: '2', avg_frame_rate: '60/1', nb_read_frames: '120' }
    const size = pixels(sizes[0])
    verifyMovie(stream, size, 120)
    for (const patch of [{ duration: '0.9' }, { width: 800 }, { avg_frame_rate: '30/1' }, { nb_read_frames: '119' }])
      expect(() => verifyMovie({ ...stream, ...patch }, size, 120)).toThrow()
  })
  it('sets the image clock to 60, drops sub-frame duplicates and holds the final picture', async () => {
    const { manifest } = await import('./movie.ts')
    expect(manifest([1, 0, 29, 30]).split('\n')).toEqual([
      'ffconcat version 1.0', 'file 0.jpg', 'option framerate 60', 'duration 0.016667',
      'file 2.jpg', 'option framerate 60', 'duration 0.483333',
      'file 3.jpg', 'option framerate 60', 'duration 0.500000',
      'file 3.jpg', 'option framerate 60', '',
    ])
  })
  it('lists all eleven parts and selects a single part at both sizes', () => {
    expect(options(['--list']).list).toBe(true)
    expect(parts.map(p => p.name)).toEqual(['home', 'arrows', 'reveal', 'compare', 'card', 'habits', 'story', 'demo', 'example', 'habit-to-round', 'built'])
    expect(options([]).base).toBeUndefined()
    expect(options(['--part', 'reveal', '--base', 'https://example.test', '--out', '../takes'])).toMatchObject({
      selected: [{ name: 'reveal' }], base: 'https://example.test', out: '../takes',
    })
    expect(() => options(['--part', 'absent'])).toThrow()
    expect(sizes).toMatchObject([
      { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 },
      { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    ])
  })
  it('opens the example before filming and holds the second result for two seconds', () => {
    const [part] = options(['--part', 'example']).selected
    expect(part).toMatchObject({ path: '/', openingMs: 0 })
    expect(part!.setup).toHaveLength(1)
    expect(part!.setup![0]!.name).toBe('Play the example')
    expect(part!.steps.map(s => s.name)).toEqual(['First arrow', 'Count the plans', 'Change the words', 'See who has the job'])
    expect(part!.steps.at(-1)).toMatchObject({ holdMs: 2000 })
  })
  it('keeps the four counts that are spoken in the film', () => {
    const say = (id: string) => {
      const h = [...madeUp.habits, ...season.habits].find(h => h.id === id)!
      return [h.team, `${h.early.hits} of ${h.early.rounds}`, `${h.later.hits} of ${h.later.rounds}`, holds(h as Parameters<typeof holds>[0]).word]
    }
    // A film cannot be changed after it is out. If one of these must change, film that part again.
    expect(say('geese-pondside-alarm')).toEqual(['The Geese', '30 of 50', '12 of 20', 'Still there.'])
    expect(say('lanterns-courtyard-defence-trapwire')).toEqual(['Lanterns', '29 of 48', '0 of 12', 'Mostly gone.'])
  })

  it('ends the habit that is gone on its later matches, as the script does', () => {
    const [part] = options(['--part', 'habits']).selected
    expect(part!.steps.map(s => s.name)).toEqual(['Pick another team', 'Open later rounds'])
  })
  it('holds the reveal until the headline is read, before it plays anything back', () => {
    const [part] = options(['--part', 'reveal']).selected
    expect(part!.steps[0]).toMatchObject({ name: 'Lock seat 5', holdMs: 6000 })
    expect(options(['--part', 'arrows']).selected[0]!.steps.at(-1)!.holdMs).toBeUndefined()
  })
  it('ends the comparison on the note about what one test can say', () => {
    const [part] = options(['--part', 'compare']).selected
    expect(part!.steps.slice(-2).map(s => s.name)).toEqual(['Put both side by side', 'Read the note'])
  })
  it('locks one arrow and shows the coach a count', () => {
    const [part] = options(['--part', 'demo']).selected
    expect(part!.steps.map(s => s.name)).toEqual(['Coach and phone', 'Show the drawing pad', 'Draw on the phone', 'Lock on the phone'])
  })
  it('films the real task list of the judge page', () => {
    const [part] = options(['--part', 'built']).selected
    expect(part!.path).toBe('/judges')
    expect(part!.steps.map(s => s.name)).toEqual(['See the tasks', 'Scroll the tasks'])
  })
  it('opens the selected habit before going to practice', () => {
    const [part] = options(['--part', 'habit-to-round']).selected
    expect(part!.path).toBe('/habits?habit=geese-pondside-alarm')
    expect(part!.steps.map(s => s.name)).toEqual(['Open the later matches', 'Practise this'])
  })
  it('uses a given address or starts and closes one local preview even on failure', async () => {
    const events: string[] = []
    const start = async () => {
      events.push('start')
      return { resolvedUrls: { local: ['http://localhost/'] }, close: async () => { events.push('close') } }
    }
    await withSite('https://example.test', async url => { events.push(url) }, start)
    await expect(withSite(undefined, async url => { events.push(url); throw Error('stop') }, start)).rejects.toThrow('stop')
    expect(events).toEqual(['https://example.test', 'start', 'http://localhost/', 'close'])
  })
  it('totals the uncut seconds separately for each size', async () => {
    expect(await runAll(parts, async (_part, size) => size.viewport.width === 390 ? 18 : 25))
      .toEqual({ 390: 198, 1280: 275 })
  })
  it('rejects the repo and its children before creating anything', () => {
    for (const dir of ['.', 'web/../takes', 'web/e2e/film/new/folder']) expect(() => outside(dir)).toThrow(/outside/)
  })
  it('finishes other takes and reports both a failure and a missing result', async () => {
    const seen: string[] = []
    await expect(runAll(parts.slice(0, 2), async (part, size) => {
      seen.push(part.name + size.viewport.width)
      if (seen.length === 1) throw Error('bad frame')
      return seen.length === 2 ? 0 : 1
    })).rejects.toThrow(/2 of 4.*bad frame/s)
    expect(seen).toHaveLength(4)
  })
}
export {}
