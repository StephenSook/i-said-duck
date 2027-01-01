import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- test both pages without a browser
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { RoundMap } from './Rounds.tsx'
import { HowCounted } from './HowCounted.tsx'
import { OwnPage, Page } from './Page.tsx'
import { files, habit, shipped } from './testing.ts'
import { join } from './join.ts'
import { ourHabits } from './own.ts'
import { sure } from './say.ts'

const geese = 'habit=geese-pondside-alarm'
const render = (query: string, data = shipped()) => renderToStaticMarkup(
  <MemoryRouter initialEntries={['/habits?' + query]}>
    {query.includes('view=us') ? <OwnPage data={data} /> : <Page data={data} />}
  </MemoryRouter>,
)
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test.each([
  [true, 'They played Cypher in the last match we have on Courtyard, Mar 5, 2031.'],
  [false, 'They did not play Cypher in the last match we have on Courtyard, Mar 5, 2031, so this may not come up.'],
] as const)('the last match stays off the card until later matches open, agent played %s', (agentPlayed, line) => {
  const id = 'lanterns-courtyard-defence-trapwire'
  const data = shipped()
  data.lastMatch = { [id]: { date: '2031-03-05', agentPlayed } }
  const query = 'habit=' + id
  expect(render(query + '&sheet=1', data)).not.toContain('the last match we have on')
  expect(text(render(query + '&later=1', data).split('</section>')[0]!)).toContain(line)
  expect(render(geese + '&later=1', data)).not.toContain('the last match we have on')
  delete data.lastMatch
  expect(render(query + '&later=1', data)).not.toContain('the last match we have on')
})

test('the habit map uses secondary buttons for other views and a main button for practice', () => {
  const page = render(geese)
  expect(page).toMatch(/class="toggle"[^>]*>Open the later match/)
  expect(page).toMatch(/class="toggle"[^>]*>Show as a table/)
  expect(page).toMatch(/class="button hb-go"[^>]*>Practise this/)
})

test('a habit without a practice round leads to one that has a round, before and after its later matches open', () => {
  const offer = 'Practise another habit'
  const query = 'habit=lanterns-courtyard-defence-trapwire'
  const data = shipped()
  expect(data.ready).not.toContain('lanterns-courtyard-defence-trapwire')
  for (const later of ['', '&later=1']) {
    expect(render(query + later, data)).toContain(offer)
    expect(render(geese + later, data)).not.toContain(offer)
  }
  data.ready = []
  expect(render(query + '&later=1', data)).not.toContain(offer)
})

test('the notes take the first column when there are no rounds to show', () => {
  const page = render('team=Acorns&map=courtyard&side=defence&ability=trademark')
  expect(page).toContain('data-seen="never"')
  expect(page).toContain('Check an old note')
  expect(page).toContain('class="hb-below"><div class="contents"><section')
  expect(render(geese)).toContain('id="hb-rounds"')
})

test('the count explains the agent and the late cutoff, with exclusions split by period', () => {
  const first = render('habit=mugs-rooftops-defence-spycam')
  expect(text(first)).toContain('with Cypher lasting at least 55 seconds')
  expect(text(first)).toContain('4 ended too soon')
  expect(text(first)).not.toContain('1 ended too soon')
  expect(text(render('habit=mugs-rooftops-defence-spycam&later=1'))).toContain('1 ended too soon')
  expect(text(render(geese + '&patch=0.1'))).toContain('25 left out by filters')
})

test('a filtered last hit is independent of order, the last miss and the later matches', () => {
  const data = shipped()
  const h = habit([[8, 15], [7, 15], [0, 15]], [[0, 12]], { state: 'dead', id: 'old' })
  for (const b of h.boxes) if (b.match === 'M2') b.window = 'after'
  h.boxes.reverse()
  data.habits = [h]
  data.habitMadeUp.old = true
  const page = render('habit=old&when=buy&later=1', data)
  expect(text(page.split('data-early=')[1]!.split('data-later=')[0]!)).toContain('Last seen Mar 1, 2031')
  expect(text(page.split('data-later=')[1]!.split('class="hb-state"')[0]!)).toContain('Not seen in later matches')
  expect(text(render('habit=old', data))).toContain('Last seen Mar 2, 2031')
  expect(text(render('habit=old', data))).not.toContain('Not seen in later matches')
})

test('the later count stays shut, and each answer row says which teams and dates it covers', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  for (const b of h.boxes) if (b.part === 'later') b.patch = '9.9'
  const first = render(geese, data)
  expect(first).not.toMatch(/12 of 20|Patch 9\.9|same five players|watched by eye/)
  const open = text(first)
  expect(open).toMatch(/The Geese.*All first matches: 30 of 50 rounds, Jan 10 to Apr 10, 2030/)
  expect(open).toMatch(/Jan 10 to Jun 10, 2030.*All attacking teams.*14 of 42 rounds with Scout.*3 teams/)
  expect(open).not.toContain('unknown')
  expect(open).toContain('One round can be in more than one row')
})

test('the detailed table starts at the latest round and leaves the source alone', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  const before = structuredClone(h.boxes)
  const table = render(geese + '&table=1&later=1', data)
  expect(text(table)).toContain('newest first')
  expect(text(table.split('<tbody>')[1]!.split('</tr>')[0]!)).toMatch(/Jun 10, 2030 Round 22 /)
  expect(h.boxes).toEqual(before)
})

test('a live habit beats a stronger old one, and the old one says when it last happened', () => {
  const old = habit([[15, 15], [15, 15]], [[0, 10]], { id: 'old', ability: 'alarmbot', state: 'dead', range: [0.8, 1] })
  const live = habit([[9, 15], [7, 15]], [[6, 10]])
  const data = { ...shipped(), habits: [old, live], habitMadeUp: { old: true, [live.id]: true } }
  expect(ourHabits(data)).toEqual([live, old])
  const page = text(render('view=us&habit=old', data))
  expect(page).toContain('Strongest early habit')
  expect(page).not.toContain('We rarely do now')
  expect(page).toMatch(/Strongest early habit.*Mar 1 to Mar 2, 2031.*Last seen Mar 2, 2031.*Not seen in later matches/)
  expect(page).toContain('Not seen in later matches')
  expect(page).not.toContain('Easiest to read')
  expect(text(render('view=us&own=The+Swans'))).toContain('Last seen May 10, 2030')
})

test('the range describes the past and carries its evidence', () => {
  expect(sure(habit([[15, 30]]), false)[0]).toMatch(/did this in 40% to 60% of rounds in the first matches.*15 of 30 rounds, Mar 1, 2031/)
})

test('a practice estimate is marked after opening the later matches', () => {
  const raw = files()
  const scene = { habitId: 'geese-pondside-alarm', pickedBecause: 'Entry time estimated.' }
  raw.pond.scenes = [scene]
  const data = join(raw)
  expect(text(render(geese, data))).not.toContain('Practice includes an estimated entry time')
  expect(text(render(geese + '&later=1', data))).toContain('Practice includes an estimated entry time')
})

test('two stopped habits cannot both be the strongest', () => {
  const first = habit([[15, 15], [15, 15]], [[0, 12]], { state: 'dead', range: [0.8, 1] })
  const next = habit([[8, 15], [9, 15]], [[0, 12]], { state: 'dead', id: 'next', ability: 'alarmbot' })
  const data = { ...shipped(), habits: [first, next], habitMadeUp: { [first.id]: true, next: true } }
  expect(text(render('view=us&habit=next', data))).not.toContain('Strongest early habit')
})

test('the pooled answer identifies the eligible teams separately from those who used it', () => {
  const answers = render('habit=teapots-courtyard-defence-turret&later=1').split('<ol class="m-0 grid')[1]!.split('</ol>')[0]!
  expect(text(answers)).toMatch(/All attacking teams.*\d+ teams counted.*Used by 2 teams.*Last seen.*Teams counted/)
})

test('a season without its own totals never borrows exclusions by habit id', () => {
  const data = { ...shipped(), recounts: undefined }
  const page = text(render('habit=mugs-rooftops-defence-spycam&later=1', data))
  expect(page).toContain('with Cypher')
  expect(page).toContain('Left-out totals unavailable')
  expect(page).not.toMatch(/4 ended too soon|55 seconds|Teams counted/)
})

test('an empty first period says nothing about whether a later filter matches', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  for (const b of h.boxes) if (b.part === 'later') b.patch = '9.9'
  const closed = render(geese + '&patch=9.9', data)
  for (const b of h.boxes) if (b.part === 'later') b.patch = '9.8'
  expect(render(geese + '&patch=9.9', data)).toBe(closed)
  expect(text(closed)).toContain('No first rounds fit these filters')
  expect(text(closed)).toContain('Open the later matches')
})

test.each([
  ['agent', 'An AI agent judged these rounds alike enough to compare. No person has checked them.'],
  ['person', 'A person approved this pair.'],
  ['coach', 'A coach approved this pair.'],
] as const)('practice shows %s on both habit views', (approvedBy, line) => {
  const raw = files()
  for (const s of raw.pond.scenes) s.approvedBy = approvedBy
  const data = join(raw)
  expect(text(render(geese, data))).toContain(line)
  expect(text(render('view=us&own=The+Geese&' + geese, data))).toContain(line)
})

test('an old file that does not say who approved a pair claims nothing', () => {
  const raw = files()
  for (const s of raw.pond.scenes) s.approvedBy = 'us'
  const page = text(render(geese, join(raw)))
  expect(page).toContain('Practise this')
  expect(page).not.toMatch(/approved this pair|AI agent|No person has checked them/)
})

test('old agent credit in the reason survives the old us field', () => {
  const raw = files()
  for (const s of raw.pond.scenes) s.pickedBecause = 'Approved by an AI agent, no human review.'
  expect(text(render(geese, join(raw)))).toContain('An AI agent judged these rounds alike enough to compare. No person has checked them.')
})

test('one weapon map covers both periods, with separate counts and no purchase claim', () => {
  const data = shipped()
  const w = data.weapons.find(w => w.team === 'The Geese')!
  const main = data.mainPlayer['The Geese/Pondside/defence/operator']!
  main.missingMovement = 3
  const query = 'team=The+Geese&map=Pondside&side=defence&ability=Operator'
  const page = text(render(query, data))
  expect(page).toContain('Holder positions in the first 40 seconds')
  expect(page).toContain('Kept from the round before in ' + w.kept + '. New that round in ' + w.bought)
  expect(page).toContain('Moved more than 5 metres in 13 of 28 rounds.')
  expect(page).toContain('Stayed close in 12. We could not see all of 3.')
  expect(page).toContain('Moved toward the enemy start ' + w.forward)
  expect(page).toContain('Moved away from it ' + w.back)
  expect(page).toContain('Moved in seconds 0 to 20 11 rounds')
  expect(page).toContain('Moved in seconds 20 to 40 4 rounds')
  expect(page).toContain('We could not see all of it 3 rounds')
  expect(page).toContain('Stayed close 12 rounds')
  expect(page).not.toMatch(/bought|handed over|stayed put/i)
  Object.assign(w, { moved: 0, early: 0, late: 0, forward: 0, back: 0 })
  delete main.missingMovement
  const old = text(render(query, data))
  expect(old).toContain('Moved more than 5 metres in 0 of 28 rounds.')
  expect(old).not.toMatch(/stayed put|both gaps|missing positions/i)
})

test('the first five are ranked by rounds and a rename alone sets changed', () => {
  for (const [roster, line] of [
    ['same-five', 'The same five played the most rounds in both parts, and played the last match we have.'],
    ['changed', 'The team name or the five players changed, in these matches or after them.'],
    ['unknown', 'We cannot compare the five who played the most rounds.'],
  ] as const) {
    const h = habit([[20, 40]], [[6, 10]], { roster, quality: '1hz' })
    expect(sure(h)).toContain(line)
    expect(sure(h, false)).not.toContain(line)
    expect(sure(h)).toContain('In some first rounds, positions were read about once a second.')
  }
})

test('one example place cannot describe every use or show intent', () => {
  const page = text(render(geese))
  expect(page).toContain('What attackers used nearby')
  expect(page).toContain('All attacking teams in rounds with this setup.')
  expect(page).toContain('One example near')
  expect(page).toContain('All habits, surest first')
  expect(text(render('habit=anchors-courtyard-defence-nanoswarm'))).toContain('No nearby uses met the count rule.')
  const data = shipped()
  data.habits.find(h => h.id === 'geese-pondside-alarm')!.side = 'attack'
  data.answers = []
  expect(text(render(geese, data))).not.toMatch(/What defenders|No nearby uses/)
})

test('the rule covers close uses, aim and the two weapon checks', () => {
  const sheet = text(renderToStaticMarkup(<HowCounted />))
  expect(sheet).toContain('If the usual first use at the spot is after 40 seconds, we count only rounds that lasted that long.')
  expect(sheet).toContain('Within 6 metres, any direction counts.')
  expect(sheet).toContain('Up to 25 metres away, aim must be within 30 degrees.')
  expect(sheet).toContain('We need 3 rounds across at least 2 matches in the same time group.')
  expect(sheet).toContain('We compare positions in two parts of the first 40 seconds.')
  expect(sheet).toContain('A gap over 5 metres counts as a move.')
  expect(sheet).toContain('Only the first use at the spot sets the time group.')
  expect(sheet).toContain('Other teams count only before the later matches.')
  const page = text(render(geese + '&table=1&later=1'))
  expect(page).toContain('40 seconds or later')
  expect(page).toContain('Starting weapon')
  expect(text(render(geese))).toContain('We did not see it')
  expect(page).toContain('No position')
})

test('the dot is the rounded player position even for a placed device', () => {
  const data = shipped()
  const h = data.habits.find(h => h.id === 'geese-pondside-alarm')!
  const b = h.boxes.find(b => b.hit && b.stood)!
  const html = renderToStaticMarkup(<RoundMap data={data} box={{ ...b, there: true }} map={h.map} />)
  expect(html).toContain(`cx="${b.stood!.x}" cy="${b.stood!.y}"`)
  expect(text(html)).toContain('The dot marks where the player stood when using it, to the nearest metre.')
})

test('our named habits keep their order and a small sample keeps its warning', () => {
  const raw = files()
  const few = habit([[2, 3]], [[1, 2]], { id: 'few' })
  raw.season.habits.push(few)
  const picks = [few.id, 'teapots-courtyard-defence-turret']
  Object.assign(raw.season, { ownHabits: picks })
  const data = join(raw)
  expect(ourHabits(data).map(h => h.id)).toEqual(picks)
  expect(ourHabits(data, 'The Swans').map(h => h.id)).toEqual(['swans-pondside-alarm'])
  const page = text(render('view=us', data))
  expect(page).toContain('Too few rounds to say.')
  expect(page).toContain('2 of 3 rounds, Mar 1, 2031')
  expect(page).toContain('Other teams')
  expect(text(renderToStaticMarkup(<HowCounted chosen />))).toContain('not typical')
  expect(text(renderToStaticMarkup(<HowCounted />))).not.toContain('not typical')
})
