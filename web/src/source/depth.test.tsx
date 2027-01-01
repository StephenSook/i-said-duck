import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- check the words without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { SeasonEvidence } from '../habits/Evidence.tsx'
import { Page } from '../habits/Page.tsx'
import { soloFiles } from '../habits/testing.ts'
import { checkFields } from './fields.ts'
import { seasonOf } from './season.ts'

test('only a different verdict puts the two dated counts inside How sure after opening', () => {
  const docs = soloFiles(false)
  const id = 'teapots-courtyard-defence-turret'
  const row = docs.tried.depth!.checks![id]!
  const h = docs.season.habits.find(h => h.id === id)!
  const render = (later = true) => renderToStaticMarkup(
    <MemoryRouter initialEntries={['/habits?habit=' + id + (later ? '&later=1' : '')]}>
      <Page data={seasonOf(docs).data} />
    </MemoryRouter>)
  const sure = () => render().split('How sure is this</summary>')[1]!.split('Check an old note')[0]!
  expect(sure()).not.toContain('The answer changes')
  row.small = 'dead'
  expect(render(false)).not.toContain('The answer changes at 2 metres')
  expect(sure()).toContain('The answer changes at 2 metres, but this season does not list the new count.')
  row.smallLater = { ...h.later, hits: 1 }
  expect(render(false)).not.toContain('mostly gone at 2 metres')
  expect(sure()).toContain('In later matches (Mar 5, 2031), the habit was still there at 3 metres (8 of 12 rounds) but mostly gone at 2 metres (1 of 12 rounds).')
  row.large = 'unclear'
  row.largeLater = { ...h.later, hits: 3, rounds: 11 }
  expect(sure()).toContain('mostly gone at 2 metres (1 of 12 rounds) and unclear at 4 metres (3 of 11 rounds).')
  row.small = 'not a habit'
  row.smallLater = { ...h.later }
  expect(sure()).toContain('but unclear at 4 metres (3 of 11 rounds). At 2 metres it does not pass our habit test.')
  row.large = h.state
  expect(sure()).toContain('At 2 metres it does not pass our habit test.')
  expect(sure()).not.toMatch(/In later matches \(|does not list the new count/)
  row.large = 'unclear'
  row.small = h.state
  expect(sure()).toContain('but unclear at 4 metres (3 of 11 rounds).')
  expect(sure()).not.toContain('at 2 metres')
  row.large = h.state
  expect(sure()).not.toMatch(/at [24] metres/)
  row.smallLater.hits = h.later.rounds + 1
  expect(() => seasonOf(docs)).toThrow()
  delete docs.tried.depth!.checks![id]
  expect(render(false)).not.toContain('counts for other circle sizes')
  expect(sure()).toContain('This season does not list counts for other circle sizes.')
})

test('missing season results say what is missing, even without a depth file', () => {
  const docs = soloFiles(false)
  const render = () => renderToStaticMarkup(<SeasonEvidence data={seasonOf(docs).data} />)
  expect(render()).toContain('Rows we left out')
  const depth = docs.tried.depth!
  depth.dropped = { rounds: 0 }
  expect(render()).toContain('0 rounds')
  depth.dropped = {}
  expect(render()).toContain('This season does not list the rows we left out.')
  expect(render()).toContain('Did our first pick come true?')
  delete depth.picks!.calls
  expect(render()).toContain('This season does not list each pick.')
  expect(render()).toContain('Our pick got')
  depth.picks = { ours: 0, plain: 0, tried: 0, from: '', to: '', short: 1, empty: 0 }
  expect(render()).toContain('No picks to score.')
  const note = { weeks: 4 as const, watched: 2, held: 1, from: '2031-04-11', to: '2031-04-12' }
  depth.stale = [{ ...note, device: null }]
  expect(render()).toContain('This season does not list results by device.')
  depth.stale = [{ ...note, device: 'turret' }]
  expect(render()).toContain('Turret, 4 to 7 weeks. 1 of 2 still held')
  delete docs.tried.depth
  const older = render()
  for (const item of ['the rows we left out', 'first picks', 'how long notes held up', 'the chance test']) {
    expect(older).toContain(`This season does not list ${item}.`)
  }
  expect(older).not.toMatch(/undefined|NaN|<details>/)
})

test('watch time follows the open rounds and hides for a filter or an older season', () => {
  const docs = soloFiles(false)
  const id = 'lanterns-courtyard-defence-trapwire'
  const row = docs.tried.depth!.checks![id]!
  const render = (query = '') => renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?habit=' + id + query]}>
    <Page data={seasonOf(docs).data} />
  </MemoryRouter>)
  expect(render()).toContain('Watching these 48 rounds takes 1 h 9 min.')
  expect(render('&later=1')).toContain('Watching all 60 rounds takes 1 h 27 min.')
  row.watch = { early: 4320, later: 1080 }
  const first = render()
  expect(first).toContain('Watching these 48 rounds takes 1 h 12 min.')
  expect(first).not.toContain('1 h 30 min')
  expect(render('&later=1')).toContain('Watching all 60 rounds takes 1 h 30 min.')
  const filtered = render('&later=1&patch=0.1')
  expect(filtered).toContain('Only patch 0.1')
  expect(filtered).not.toContain('Watching ')
  expect(render('&patch=0.1')).not.toContain('Watching ')
  delete row.watch
  expect(render()).not.toContain('Watching ')
  expect(render('&later=1')).not.toContain('Watching ')
})

test('watch time needs two whole totals within the counted rounds', () => {
  const docs = soloFiles(false)
  const h = docs.season.habits[0]!
  const row = docs.tried.depth!.checks![h.id]!
  delete row.after
  const valid = { early: 300 * h.early.rounds, later: 300 * h.later.rounds }
  row.watch = valid
  expect(() => checkFields(docs)).not.toThrow()
  for (const watch of [null, { early: 1 }, { ...valid, extra: 1 }, { ...valid, early: valid.early + 1 },
    ...[-1, 0, 1.5, NaN, Infinity].map(later => ({ ...valid, later }))]) {
    Object.assign(row, { watch })
    expect(() => checkFields(docs)).toThrow()
  }
  row.watch = valid
  h.later = { ...h.later, hits: 0, rounds: 0, series: 0 }
  expect(() => checkFields(docs)).toThrow()
  delete row.watch
  expect(() => checkFields(docs)).not.toThrow()
})

test('the counts after a won and a lost round, and the later ones only when the later matches are open', () => {
  const docs = soloFiles(false)
  const id = 'lanterns-courtyard-defence-trapwire'
  const row = docs.tried.depth!.checks![id]!
  const later = { hits: 0, rounds: 11, series: 1, from: '2031-03-05', to: '2031-03-05' }
  const render = (query = '') => renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?habit=' + id + query]}>
    <Page data={seasonOf(docs).data} />
  </MemoryRouter>)
  const first = render()
  expect(first).toContain('Do they do it after a lost round too?')
  expect(first).toContain('After a won round: 13 of 20 rounds, Mar 1 to Mar 4, 2031, 4 matches.')
  expect(first).toContain('After a lost round: 12 of 24 rounds, Mar 1 to Mar 4, 2031, 4 matches.')
  expect(first).toContain('We leave out the first round of each half.')
  expect(first).not.toContain('Later matches')
  expect(first).not.toContain('too few rounds to say')

  row.after!.won.later = later
  const opened = render('&later=1')
  expect(opened).toContain('Later matches</b><span>Too few rounds to say.</span>')
  expect(opened.match(/After a (won|lost) round:/g)).toHaveLength(2)
  expect(opened.match(/A gap this small can be chance\./g)).toHaveLength(1)
})

test('the counts after a won and a lost round never hold more than the habit itself, and a season may leave them out', () => {
  const docs = soloFiles(false)
  const id = 'lanterns-courtyard-defence-trapwire'
  const row = docs.tried.depth!.checks![id]!
  const h = docs.season.habits.find(one => one.id === id)!
  const count = (hits: number, rounds: number) => ({ hits, rounds, series: 1, from: '2031-03-01', to: '2031-03-01' })
  const wrong = (after: unknown) => {
    Object.assign(row, { after })
    return expect(() => seasonOf(docs))
  }
  const [hits, rounds] = [h.early.hits, h.early.rounds]
  const good = { won: { early: count(10, 20), later: null }, lost: { early: count(hits - 10, rounds - 20), later: null } }
  wrong(good).not.toThrow()
  wrong({ ...good, won: { ...good.won, early: count(21, 20) } }).toThrow()
  wrong({ ...good, won: { ...good.won, early: count(10, 21) } }).toThrow()
  wrong({ ...good, won: { ...good.won, early: count(11, 20) } }).toThrow()
  wrong({ ...good, won: { ...good.won, early: count(1, 9) } }).toThrow()
  wrong({ ...good, lost: { early: null } }).toThrow()
  // More misses than the habit has, a match too many, and a day outside its own dates.
  wrong({ ...good, lost: { ...good.lost, early: { ...good.lost.early, hits: 0 } } }).toThrow()
  wrong({ ...good, lost: { ...good.lost, early: { ...good.lost.early, series: 5 } } }).toThrow()
  wrong({ ...good, lost: { ...good.lost, early: { ...good.lost.early, to: '2032-01-01' } } }).toThrow()
  Reflect.deleteProperty(row, 'after')
  expect(() => seasonOf(docs)).not.toThrow()
})

test('only a season with evidence shows the comparisons', () => {
  const docs = soloFiles(false)
  const render = () => renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?habit=teapots-courtyard-defence-turret']}>
    <Page data={seasonOf(docs).data} />
  </MemoryRouter>)
  expect(render()).toContain('They do this a lot. So does everyone.')
  expect(render()).toContain('Same attacking teams against')
  expect(render()).toMatch(/More than chance|Could be chance/)
  Reflect.deleteProperty(docs.tried, 'depth')
  expect(render()).not.toMatch(/So does everyone|Same attacking teams|More than chance|Could be chance/)
  expect(render()).toContain('This season does not list the chance test for this habit.')
  expect(render()).toContain('This season does not list this comparison.')
  expect(render()).toContain('This season does not list spots that teams shared.')
})

test('optional data has exact keys and possible counts', () => {
  const docs = soloFiles(false)
  for (const depth of [{ dropped: { uses: -1 } }, { checks: { x: { moreThanChance: 1 } } },
    { shuffle: { observed: 1, round: [1], match: [0, 1] } }, { private: true }, { common: [{}] }, { comparisons: [{}] }, { next: { x: {} } }, { newSpots: [{}] },
    { stale: [{ weeks: 4, device: null, held: 3, watched: 2, from: '2031-03-11', to: '2031-03-12' }] }]) {
    expect(() => seasonOf({ ...docs, tried: { ...docs.tried, depth } })).toThrow()
  }
})

test('a new setup may use a device that the team never used before, but the team must be one we counted there', () => {
  const docs = soloFiles(false)
  const spot = docs.tried.depth!.newSpots![0]!
  docs.tried.tried = docs.tried.tried.filter(t => t.team !== spot.team || t.map !== spot.map || t.ability !== spot.ability)
  expect(docs.tried.tried.some(t => t.team === spot.team && t.map === spot.map && t.side === spot.side)).toBe(true)
  expect(() => seasonOf(docs)).not.toThrow()
  docs.tried.tried = docs.tried.tried.filter(t => t.team !== spot.team || t.map !== spot.map)
  expect(() => seasonOf(docs)).toThrow()
})

test('aggregate counts survive without boxes or pairs and practice uses the labelled sample', () => {
  const docs = soloFiles(false)
  docs.season.permissions = { dates: true, opponents: true, singleRounds: false, roundPairs: false }
  for (const h of [...docs.season.habits, ...docs.habits.habits]) h.boxes = []
  docs.world.name = 'Test floor'
  for (const h of docs.habits.habits) h.map = docs.world.name
  for (const t of docs.tried.tried) if (t.map === 'Pondside') t.map = docs.world.name
  docs.weapons.weapons = []
  docs.weapons.mainPlayer = {}
  docs.scenes = []
  docs.places.places = {}
  // One use at another spot is one round, so it may not come along either.
  expect(() => checkFields(docs)).toThrow()
  for (const row of Object.values(docs.tried.depth!.checks!)) { delete row.after; delete row.full; delete row.wider; delete row.sameEvent }
  delete docs.tried.depth!.comparisons
  const spots = Object.values(docs.tried.depth!.next!)
  for (const row of spots) for (const part of ['early', 'later'] as const) if (row[part]?.hits === 1) row[part] = null
  const allowed = spots[0]!.early
  spots[0]!.early = { at: { x: 1, y: 1 }, hits: 1 }
  expect(() => seasonOf(docs)).toThrow()
  spots[0]!.early = allowed
  const call = docs.tried.depth!.picks!.calls![0]!
  const { hits } = call.early
  call.early.hits = 1
  expect(() => seasonOf(docs)).toThrow()
  call.early.hits = hits
  expect(() => checkFields(docs)).not.toThrow()
  // A second count beside the first could leave one round when the two are compared.
  const [id, size] = Object.entries(docs.tried.depth!.checks!)[0]!
  size.smallLater = { ...docs.season.habits.find(h => h.id === id)!.later }
  expect(() => checkFields(docs)).toThrow()
  delete size.smallLater
  for (const key of ['full', 'wider'] as const) {
    const row = Object.values(soloFiles(false).tried.depth!.checks!).find(c => c[key])!
    Object.assign(size, { [key]: row[key] }, key === 'wider' && { sameEvent: row.sameEvent })
    expect(() => checkFields(docs)).toThrow()
    docs.season.permissions!.singleRounds = true
    expect(() => checkFields(docs)).not.toThrow()
    docs.season.permissions!.singleRounds = false
    delete size[key]
    delete size.sameEvent
  }
  expect(() => checkFields(docs)).not.toThrow()
  const { comparisons } = soloFiles(false).tried.depth!
  docs.tried.depth!.comparisons = comparisons
  expect(() => checkFields(docs)).toThrow()
  delete docs.tried.depth!.comparisons
  const [name, main] = Object.entries(soloFiles(false).weapons.mainPlayer).find(([, m]) => m.windows)!
  docs.weapons.mainPlayer = { [name]: { ...main } }
  expect(() => checkFields(docs)).toThrow()
  delete docs.weapons.mainPlayer[name]!.windows
  expect(() => checkFields(docs)).toThrow() // the later holders, and through them the holders before
  delete docs.weapons.mainPlayer[name]!.change
  expect(() => checkFields(docs)).not.toThrow()
  docs.weapons.mainPlayer = {}
  const { content, data } = seasonOf(docs)
  expect(content.world.name).toBe('Pondside')
  expect(content.madeUp).toBe(true)
  expect(data.ready).toEqual([])
  const html = renderToStaticMarkup(<MemoryRouter><Page data={data} /></MemoryRouter>)
  expect(html).toContain('data-seen="habit"')
  expect(html).not.toMatch(/Every round|Not seen in first matches|of 0 rounds/)
})

test('a smaller or larger circle cannot be called gone while its count is high', () => {
  const docs = soloFiles(false)
  const id = 'teapots-courtyard-defence-turret'
  const { later } = docs.season.habits.find(h => h.id === id)!
  const row = docs.tried.depth!.checks![id]!
  Object.assign(row, { small: 'dead', smallLater: { ...later, hits: 1 } })
  expect(() => checkFields(docs)).not.toThrow()
  for (const wrong of [{ small: 'dead', hits: later.rounds }, { small: 'alive', hits: 0 }]) {
    Object.assign(row, { small: wrong.small, smallLater: { ...later, hits: wrong.hits } })
    expect(() => checkFields(docs)).toThrow()
  }
})

test('two time windows cannot add up to less than the whole', () => {
  const docs = soloFiles(false)
  for (const view of docs.weapons.weapons) {
    const windows = docs.weapons.mainPlayer[[view.team, view.map, view.side, view.weapon.toLowerCase()].join('/')]?.windows
    const whole = view.cells.find(c => windows && c.count >= 2 * windows.minCell)
    if (!windows || !whole) continue
    // One window may leave out a count under the limit, but no more than that.
    windows.s20to40 = []
    windows.s0to20 = [{ ...whole, count: whole.count - windows.minCell + 1 }]
    const others = view.cells
    view.cells = [whole]
    expect(() => seasonOf(docs)).not.toThrow()
    windows.s0to20[0]!.count--
    expect(() => seasonOf(docs)).toThrow()
    view.cells = others
    return
  }
  throw Error('the sample needs a place with enough rounds')
})

test('recounts wait for later matches and a short side never gives a comparison', () => {
  const docs = soloFiles(false)
  const id = 'teapots-courtyard-defence-turret'
  const d = docs.tried.depth!
  d.checks![id]!.small = 'dead'
  const pair = d.comparisons!.find(c => c.habitId === id)!
  pair.without = { ...pair.without!, hits: 1, rounds: 9, series: 1 }
  const render = (later: number) => renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?habit=' + id + '&later=' + later]}>
    <Page data={seasonOf(docs).data} />
  </MemoryRouter>)
  expect(render(0)).not.toContain('2 metres')
  expect(render(1)).toContain('2 metres')
  expect(render(1)).toContain('Too few rounds to compare.')
})

test.each(['dates', 'opponents'] as const)('hiding %s keeps examples and the other fields', key => {
  const docs = soloFiles(false)
  docs.season.permissions = { dates: true, opponents: true, singleRounds: true, roundPairs: true, [key]: false }
  expect(() => seasonOf(docs)).toThrow()
  if (key === 'dates') {
    delete docs.season.lastMatch
    delete docs.season.landings
    for (const scene of docs.scenes) Object.assign(scene, { approvedAt: null })
    for (const h of [...docs.season.habits, ...docs.habits.habits]) for (const b of h.boxes) b.date = null
  } else {
    for (const h of [...docs.season.habits, ...docs.habits.habits]) for (const b of h.boxes) b.opponent = null
    docs.tried.oldNotes = []
  }
  const input = JSON.parse(JSON.stringify(docs, (k, v) =>
    key === 'dates' && (k === 'from' || k === 'to') && typeof v === 'string' ? '' : v))
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?habit=teapots-courtyard-defence-turret&later=1&table=1']}>
    <Page data={seasonOf(input).data} />
  </MemoryRouter>)
  expect(html).toContain('See it yourself')
  expect(html).not.toMatch(/Invalid Date|undefined|null, /)
  if (key === 'dates') expect(html.replace(/<[^>]+>/g, '')).not.toMatch(/newest first|2031|\d+ of \d+ rounds|\d%/)
  else expect(html).toContain('2031')
})

test('a shared spot explains its rejection even outside the top five', () => {
  const docs = soloFiles(false)
  const { team, map, side, ability } = docs.tried.depth!.common!.at(-1)!
  const page = renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?' + new URLSearchParams({ team, map, side, ability })]}>
    <Page data={seasonOf(docs).data} />
  </MemoryRouter>)
  expect(page).toContain('Other teams used this spot too.')
})

test('weeks with a count show up on both pages and missing weeks stay blank', () => {
  const docs = soloFiles(false)
  docs.tried.depth!.stale = [null, 'turret'].map(device => ({
    device, weeks: 4, watched: 2, held: 1, from: '2031-04-11', to: '2031-04-12',
  }))
  const { data } = seasonOf(docs)
  const how = renderToStaticMarkup(<SeasonEvidence data={data} />)
  const habit = renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?later=1&habit=teapots-courtyard-defence-turret']}>
    <Page data={data} />
  </MemoryRouter>)
  for (const page of [how, habit]) {
    expect(page).toContain('4 to 7 weeks')
    expect(page).toContain('1 of 2 still held, Apr 11, 2031 to Apr 12, 2031')
    expect(page).not.toContain('12 or more weeks')
  }
})

test('a season keeps its other spots, and one that does not fit its habit is refused', () => {
  const docs = soloFiles(false)
  const { next, newSpots } = docs.tried.depth!
  expect(seasonOf(docs).data.depth).toMatchObject({ next, newSpots })
  const [id, row] = Object.entries(next!)[0]!
  const [fresh] = newSpots!
  for (const wrong of [{ next: { nobody: row } }, { next: { [id]: { ...row, lower: row.compared + 1 } } },
    { next: { [id]: { ...row, early: { ...row.early!, hits: 9999 } } } }, { next: { [id]: { ...row, early: { at: { x: 9999, y: 1 }, hits: 1 } } } },
    { newSpots: [{ ...fresh!, team: 'Nobody' }] }, { newSpots: [{ ...fresh!, ability: 'Kettle' }] }, { newSpots: [{ ...fresh!, early: { ...fresh!.early, hits: 1 } }] },
    { newSpots: [{ ...fresh!, later: { ...fresh!.later, hits: 1 } }] }])
    expect(() => seasonOf({ ...docs, tried: { ...docs.tried, depth: { ...docs.tried.depth, ...wrong } } }), JSON.stringify(wrong)).toThrow()
})

test('weapon places follow the time choice and older files show only the combined map', () => {
  const docs = soloFiles(false)
  const main = docs.weapons.mainPlayer['Anchors/courtyard/defence/odin']!
  const view = docs.weapons.weapons.find(w => w.team === 'Anchors')!
  const render = (choice = '') => renderToStaticMarkup(
    <MemoryRouter initialEntries={['/habits?team=Anchors&map=courtyard&side=defence&ability=Odin' + choice]}>
      <Page data={seasonOf(docs).data} />
    </MemoryRouter>)
  delete main.windows
  delete main.change
  const old = render()
  expect(old).toContain('Holder positions in the first 40 seconds.')
  expect(old).not.toContain('0 to 20 s</button>')
  expect(old).not.toContain('Did the main Odin holder change?')
  const spot = view.cells[0]!
  main.windows = { map: view.map, minCell: spot.count, s0to20: [spot], s20to40: [] }
  main.change = { changed: true, hits: 2, rounds: 2, from: view.held.to, to: view.held.to }
  const first = render()
  expect(first).toContain('Did the main Odin holder change?')
  expect(first).toContain('The main holder changed.')
  expect(first).toContain('aria-pressed="true">0 to 20 s</button>')
  expect(first).toContain('Holder positions from 0 to 20 seconds.')
  expect(first).toContain('Places from 0 to 20 seconds.')
  expect(first.match(/Stood near /g)).toHaveLength(1)
  const late = render('&positions=s20to40')
  expect(late).toContain(`No spot had ${spot.count} or more rounds`)
  expect(late).not.toContain('Stood near ')
  const combined = render('&positions=both')
  expect(combined).toContain('Holder positions in the first 40 seconds.')
  expect(combined.match(/Stood near /g)).toEqual(old.match(/Stood near /g))
  main.windows.s0to20 = []
  expect(render()).toContain('aria-pressed="true">Both</button>')
})

test('weapon windows need two lists of anonymous spots within the combined counts', () => {
  const docs = soloFiles(false)
  const main = docs.weapons.mainPlayer['Teapots/courtyard/defence/operator']!
  const view = docs.weapons.weapons.find(w => w.team === 'Teapots')!
  const spot = view.cells[0]!
  view.cells = [spot]
  const windows = { map: 'courtyard', minCell: 2, s0to20: [], s20to40: [spot] }
  main.windows = windows
  expect(() => seasonOf(docs)).not.toThrow()
  for (const bad of [null, { map: 'courtyard', s0to20: [], minCell: 2 }, { ...windows, map: 'rooftops' },
    { ...windows, minCell: 0 }, { ...windows, s0to20: {} }, { ...windows, s20to40: [spot, spot] },
    ...[{ player: 'private' }, { x: 999 }, { level: -1 }, { count: 1 }, { count: spot.count + 1 }]
      .map(change => ({ ...windows, s20to40: [{ ...spot, ...change }] }))]) {
    Object.assign(main, { windows: bad })
    expect(() => seasonOf(docs)).toThrow()
  }
})

test('first picks, wider spots, full buys and anonymous Operator changes use dated counts', () => {
  const docs = soloFiles(false)
  const { data } = seasonOf(docs)
  const render = (query: string) => renderToStaticMarkup(<MemoryRouter initialEntries={['/habits?' + query]}>
    <Page data={data} />
  </MemoryRouter>)
  const id = 'teapots-courtyard-defence-turret'
  const first = render('habit=' + id)
  expect(first).toContain('Within 4 metres')
  expect(first).toMatch(/\d+ cases for this team and \d+ in all/)
  expect(first).not.toContain('Later with full gear')
  expect(render('habit=' + id + '&later=1')).toContain('Later with full gear')
  expect(render('team=Teapots&map=courtyard&side=defence&ability=Operator')).toContain('a different player')
  const score = data.depth!.picks!
  expect(score.tried).toBeGreaterThan(0)
  const said = (ours: number, plain: number) => {
    Object.assign(score, { ours, plain })
    return renderToStaticMarkup(<SeasonEvidence data={data} />)
  }
  expect(said(10, 9)).toContain('About even. A gap this small can be chance.')
  expect(said(9, 11)).toContain('About even.')
  expect(said(4, 4)).toContain('They tied.')
  expect(said(9, 1)).toContain('Our pick did better.')
  const html = said(1, 9)
  expect(html).toContain('The plain guess did better.')
  expect(html).toContain('1 of ' + score.tried)
  expect(html).toContain('9 of ' + score.tried)
  expect(html).toContain('2031')
  docs.tried.depth!.picks!.ours = score.tried + 1
  expect(() => seasonOf(docs)).toThrow()
})

test('reject impossible recounts and extra holder fields', () => {
  const docs = soloFiles(false)
  const checks = docs.tried.depth!.checks!
  const id = 'teapots-courtyard-defence-turret'
  const row = checks[id]!
  const holder = docs.weapons.mainPlayer['Teapots/courtyard/defence/operator']!
  const change = holder.change!
  expect(() => seasonOf(docs)).not.toThrow()
  for (const wrong of [
    { ...row, teamTries: row.tries! + 1 },
    { ...row, wider: { ...row.wider!, rounds: row.wider!.rounds + 1 } },
    { ...row, full: { ...row.full!, later: { ...row.full!.later!, hits: row.full!.later!.hits + 1 } } },
  ]) {
    checks[id] = wrong
    expect(() => seasonOf(docs)).toThrow()
  }
  checks[id] = row
  for (const wrong of [{ ...change, hits: change.rounds + 1 }, { ...change, player: 'private' }]) {
    holder.change = wrong
    expect(() => seasonOf(docs)).toThrow()
  }
})
