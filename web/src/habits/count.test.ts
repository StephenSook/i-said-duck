import { expect, test } from 'vitest'
import { change, countOf, everyView, extras, find, menu, read, slice, strongest, write } from './count.ts'
import { box, habit, shipped } from './testing.ts'

const data = shipped()
const at = (text: string) => read(new URLSearchParams(text), data)
const seen = (text: string) => find(at(text), data)

test('a weapon total never claims an extra filter that cannot change it', () => {
  const url = 'team=The+Geese&map=Pondside&side=defence&ability=Operator'
  const look = at(url + '&weapon=Odin&patch=0.2&when=buy&comp=cypher')
  expect(find(look, data)).toMatchObject({ kind: 'weapon', view: { weapon: 'Operator' } })
  expect(look).toEqual(at(url))
  expect(at('habit=geese-pondside-alarm&weapon=Odin').weapon).toBe('Odin')
})

test('a link that names only a weapon opens the fullest count of another team', () => {
  const some = data.weapons.find(w => w.weapon === 'Operator' && w.side === 'defence')!
  const row = (team: string, hits: number) => ({ ...some, team, held: { ...some.held, hits, rounds: 90 } })
  const weapons = [row('Few', 4), row('Many', 40), row('Own', 60)]
  const season = { ...data, ownTeam: 'Own', weapons }
  expect(read(new URLSearchParams('ability=Operator&side=defence'), season).team).toBe('Many')
  expect(read(new URLSearchParams('ability=Operator&side=defence&own=Many'), season).team).toBe('Own')
  expect(read(new URLSearchParams('ability=Operator&side=defence&team=Few'), season).team).toBe('Few')
  expect(read(new URLSearchParams('ability=Operator&side=defence'), { ...season, weapons: weapons.slice(2) }).team).toBe('Own')
})

test('a time in the link that does not exist is dropped, and never empties a habit', () => {
  expect(at('habit=geese-pondside-alarm&when=typo')).toEqual(at('habit=geese-pondside-alarm'))
  expect(at('habit=geese-pondside-alarm&when=buy').when).toBe('buy')
})

test('counts come from boxes, one part at a time', () => {
  const h = habit([[3, 4], [2, 4]], [[1, 5]])
  expect(countOf(h.boxes, 'early')).toEqual({ hits: 5, rounds: 8, series: 2, from: '2031-03-01', to: '2031-03-02' })
  expect(countOf(h.boxes, 'later')).toEqual({ hits: 1, rounds: 5, series: 1, from: '2031-03-03', to: '2031-03-03' })
  expect(countOf([], 'early')).toEqual({ hits: 0, rounds: 0, series: 0, from: '', to: '' })
  expect(countOf([box({ date: null })], 'early')).toEqual({ hits: 1, rounds: 1, series: 1, from: '', to: '' })
})

test('30 of 60 beats 2 of 3, because we sort by the low end of the range', () => {
  const few = habit([[2, 3]], [], { id: 'few', range: [0.17, 0.88] })
  const many = habit([[30, 60]], [], { id: 'many', range: [0.39, 0.6] })
  expect(few.early.hits / few.early.rounds).toBeGreaterThan(many.early.hits / many.early.rounds)
  expect(strongest([few, many]).map((h) => h.id)).toEqual(['many', 'few'])
})

test('with nothing in the link, the page opens on the strongest habit with a round to practise', () => {
  const first = at('')
  expect(find(first, data)).toMatchObject({ kind: 'habit', habit: { id: 'geese-pondside-alarm' } })
  expect(data.ready).toContain('geese-pondside-alarm')
})

test('a link opens the same view again', () => {
  for (const text of everyView(data)) {
    const look = at(text)
    expect(read(write(look), data), text).toEqual(look)
  }
})

test('a link with only a habit id, or only a team, is filled in', () => {
  expect(at('habit=mugs-rooftops-defence-spycam')).toMatchObject({ team: 'Mugs', map: 'rooftops', side: 'defence', ability: 'spycam' })
  expect(at('team=Anchors')).toMatchObject({ team: 'Anchors', map: 'courtyard', ability: 'nanoswarm' })
})

test('patch, weapon and line-up leave rounds out. Round time never does', () => {
  const boxes = [
    box({ patch: '0.1', weapon: 'vandal', window: 'buy' }), box({ patch: '0.2', weapon: 'vandal', window: 's0to20' }),
    box({ patch: '0.2', weapon: 'classic', window: 'buy', comp: ['jett', 'cypher'] }), box({ hit: false, patch: '0.2', window: null }),
  ]
  const h = { ...habit([[1, 1]]), boxes }
  const hits = (more: object) => { const c = countOf(slice(h, { ...at(''), ...more }), 'early'); return [c.hits, c.rounds] }
  expect(hits({})).toEqual([3, 4])
  expect(hits({ patch: '0.2' })).toEqual([2, 3])
  expect(hits({ weapon: 'classic' })).toEqual([1, 1])
  expect(hits({ comp: 'cypher,jett' })).toEqual([1, 1])
  expect(hits({ when: 'buy' })).toEqual([2, 4])
  expect(hits({ when: 'after' })).toEqual([0, 4])
})

test('changing the ability never moves another filter', () => {
  const now = at('team=Teapots&map=courtyard&side=defence&ability=turret')
  for (const { ability } of data.abilities) {
    expect(change(now, 'ability', ability, data)).toMatchObject({ team: 'Teapots', map: 'courtyard', side: 'defence', ability })
  }
})

test('a new opponent keeps the filters when they fit, and else shows what that team does', () => {
  const now = at('team=Teapots&map=courtyard&side=defence&ability=turret')
  expect(change(now, 'team', 'Lanterns', data)).toMatchObject({ team: 'Lanterns', map: 'courtyard', ability: 'trapwire' })
  expect(change(now, 'team', 'Mugs', data)).toMatchObject({ team: 'Mugs', map: 'rooftops', ability: 'spycam' })
  expect(change(now, 'map', 'rooftops', data)).toMatchObject({ team: 'Teapots', map: 'rooftops' })
})

test('an extra filter that the new view does not have is let go', () => {
  const now = at('team=Anchors&map=courtyard&side=defence&ability=nanoswarm&patch=0.2&comp=cypher,fade,killjoy,raze,viper')
  const next = change(now, 'team', 'Lanterns', data)
  expect(next).toMatchObject({ patch: '0.2', comp: '' })
})

test('picking an agent shows one of that agent abilities', () => {
  const now = at('team=Teapots&map=courtyard&side=defence&ability=turret')
  expect(change(now, 'agent', 'cypher', data)).toMatchObject({ agent: 'cypher', team: 'Teapots', map: 'courtyard' })
  expect(data.abilities.find((a) => a.ability === change(now, 'agent', 'cypher', data).ability)!.agent).toBe('cypher')
})

test('each empty view knows its own reason', () => {
  const T = 'map=courtyard&side=defence'
  expect(seen(`team=Acorns&${T}&ability=trademark`)).toMatchObject({ kind: 'empty', why: 'never', count: { rounds: 60 } })
  expect(seen(`team=Kettles&${T}&ability=shear`)).toMatchObject({ kind: 'empty', why: 'few', count: { rounds: 12 } })
  expect(seen('team=The Geese&map=courtyard&side=defence&ability=turret')).toMatchObject({ kind: 'empty', why: 'none' })
  expect(seen(`team=Mugs&${T}&ability=sonic-sensor`)).toMatchObject({ kind: 'empty', why: 'unrecorded' })
  expect(seen(`team=Teapots&${T}&ability=trapwire`)).toMatchObject({ kind: 'empty', why: 'spread' })
  expect(seen('team=Nobody')).toMatchObject({ kind: 'empty', why: 'none' })
})

test('one spot is called missing only where somebody looked for one', () => {
  const open = data.tried.filter((t) => t.used.rounds >= 40 && t.used.hits > 0 && !t.tested)
  expect(open.length).toBeGreaterThan(0)
  for (const t of open) expect(seen(`team=${t.team}&map=${t.map}&side=${t.side}&ability=${t.ability}`)).toMatchObject({ kind: 'empty', why: 'unsearched' })
  const late = { ...data, habits: [], tried: data.tried.map((t) => ({ ...t, tested: false })) }
  expect(find(at(`team=Teapots&map=courtyard&side=defence&ability=trapwire`), late)).toMatchObject({ kind: 'empty', why: 'few', count: { rounds: 60 } })
})

test('an ability the feed does not record is never called unused', () => {
  const missing = data.abilities.filter((a) => !a.recorded)
  expect(missing.length).toBeGreaterThan(0)
  for (const a of missing) for (const team of menu(at(''), data).team) {
    expect(seen(`team=${team}&map=courtyard&side=defence&ability=${a.ability}`)).toMatchObject({ kind: 'empty', why: 'unrecorded' })
  }
})

test('extra filters with no rounds left say so, and with rounds but no hits they do not', () => {
  const none = 'habit=anchors-courtyard-defence-nanoswarm&patch=9.9'
  expect(seen(none)).toMatchObject({ kind: 'empty', why: 'none' })
  expect(seen('habit=anchors-courtyard-defence-nanoswarm&when=after')).toMatchObject({ kind: 'empty', why: 'never', count: { hits: 0, rounds: 48 } })
})

test('abilities stand in the order devices, recon, smokes, stall, flashes, and big weapons last', () => {
  const groups = menu(at('team=Teapots&map=courtyard'), data).ability
  expect(groups.map((g) => g.kind)).toEqual(['device', 'recon', 'stall', 'flash', 'weapon'])
  expect(groups[0]!.list.map((a) => a.agent).filter((a, i, all) => a !== all[i - 1])).toEqual(['cypher', 'killjoy', 'vyse', 'chamber', 'deadlock'])
  expect(menu(at('map=Pondside'), data).ability.map((g) => g.kind)).toEqual(['device', 'recon', 'smoke', 'flash', 'weapon'])
})

test('every view gives a habit, a weapon or a reason, and there are many', () => {
  const kinds = { stand: 0, habit: 0, weapon: 0, empty: 0 }
  for (const text of everyView(data)) kinds[seen(text).kind]++
  expect(kinds.habit).toBeGreaterThan(500)
  expect(kinds.weapon).toBeGreaterThanOrEqual(data.weapons.length)
  expect(kinds.empty).toBeGreaterThan(300)
})

test('the extra filters offer only what is in the rounds', () => {
  const look = at('habit=teapots-courtyard-defence-turret')
  expect(extras(look, data).patch).toEqual(['0.1', '0.2'])
  expect(extras(look, data).comp).toHaveLength(2)
  expect(extras(at('team=Teapots&map=courtyard&side=defence&ability=Operator'), data).patch).toEqual([])
})

test('a link does not mind capital letters', () => {
  expect(at('team=the swans&map=pondside&ability=odin')).toMatchObject({ team: 'The Swans', map: 'Pondside', ability: 'Odin' })
  expect(at('team=Nobody at all')).toMatchObject({ team: 'Nobody at all' })
})

test('every link opens exactly the view it was made from', () => {
  const all = everyView(data)
  expect(all.length).toBeGreaterThan(2000)
  expect(all.filter((text) => String(write(at(text))) !== text)).toEqual([])
})
