import { day } from '../web/src/ui/words.ts'

type Row = [question: string, answer: string, evidence: string, dates: string]
type Fields = Record<string, unknown>
const fields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {}
const count = (n: unknown, total: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= total
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const short = (n: number) => Number(n.toFixed(2))
const date = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s))
  && new Date(s).toISOString().startsWith(s)

// The published mark is a separate check. It cannot answer the question about people.
function aiCheck(facts: unknown): [string, string, string] | undefined {
  if (!Array.isArray(facts)) return
  const say = (id: string) => {
    const matches = facts.filter(f => fields(f).id === id)
    const text = fields(matches[0]).say
    return matches.length === 1 && typeof text === 'string' ? text : ''
  }
  if (say('marker') !== 'The marker was an AI agent, not a person') return
  const score = /^It agreed in (\d+) of (\d+)\. Our bar was (\d+), so it missed$/.exec(say('score'))
  const when = /^drawn, marked and scored on ([A-Z][a-z]{2} \d{1,2}, \d{4})$/.exec(say('scored-on'))?.[1]
  if (!score || !when || !Number.isFinite(Date.parse(when + ' UTC'))) return
  const iso = new Date(when + ' UTC').toISOString().slice(0, 10)
  const agreed = Number(score[1]), total = Number(score[2]), target = Number(score[3])
  if (day(iso) !== when || !Number.isSafeInteger(total) || !count(agreed, total) || !count(target, total) || agreed >= target) return
  return ['Not tested yet with people', `AI marks only. We missed our goal. ${agreed} of ${total} made-up drawings matched. We aimed for ${target}.`, when]
}

// These two ran on match data. Saying "not tested" would hide that, and the numbers need a yes first.
const PRIVATE: [string, string, string] = ['Tested, not shown yet', 'We ran it on match data. This page cannot show those numbers.', '']

export function testTable(source: unknown, example?: unknown) {
  const file = fields(source)
  const input = fields(file.tests)
  return table(file, input.madeUp === true ? input : {}, example)
}

// Only the versioned season reader can supply results in place of the build examples.
export function seasonTable(example: ReturnType<typeof testTable>, season?: { tests?: Fields }) {
  if (typeof season?.tests?.madeUp !== 'boolean') return example
  return table({}, season.tests, undefined, example.rows)
}

function table(file: Fields, tests: Fields, example?: unknown, fallback?: Row[]) {
  const rows: Row[] = []
  /** Without `needs` the question appears only once it was measured. */
  function row(question: string, needs: string | null, value: unknown,
    result: (data: Fields, total: number) => [string, string] | undefined,
    otherwise?: [string, string, string]) {
    if (needs === null && value === undefined) return
    const data = fields(value)
    const { from, to } = data
    const total = data.total ?? data.rounds
    const hidden = fallback && value === tests.habits && 'faded' in data && from === '' && to === ''
    if ((hidden || (date(from) && date(to) && from <= to)) && positive(total)) {
      const answer = result(data, total)
      if (answer) {
        if (fallback) answer[1] = answer[1].replace(/\.$/, '') + '. Counted by ' + data.countedBy + '.'
        rows.push([question, ...answer, hidden ? 'Dates unavailable' : from === to ? day(from) : `${day(from)} to ${day(to)}`])
        return
      }
    }
    if (fallback) {
      if (value !== undefined) throw Error('Invalid season result.')
      rows.push(fallback[rows.length]!)
      return
    }
    rows.push([question, ...otherwise ?? ['Not tested yet', needs === null ? 'The result is not complete.' : 'Needs ' + needs, ''] as const])
  }

  row('Do habits come back in later matches?', 'later matches.', 'habits' in tests ? tests.habits : example, ({ held, faded, unclear, from }, total) => {
    if (!count(held, total)) return
    const label = `${total} ${tests.madeUp === false ? '' : 'made-up '}${total === 1 ? 'habit' : 'habits'}`
    const answer = held === 0 ? 'None held' : held === total ? 'All held' : 'Some held'
    if (faded === undefined && unclear === undefined) return [answer, `${held} of ${label}`]
    if (!count(faded, total) || !count(unclear, total) || held + faded + unclear !== total) return
    const scope = example && !('habits' in tests) ? 'All maps. ' : ''
    const first = from ? `${scope}${held} of ${label} held` : `${label} tested. ${held} held`
    return [held === 0 && unclear ? 'Not clear yet' : answer, `${first}. ${faded} faded. ${unclear} unclear.`]
  })
  row('Does the simple count beat the other methods?', '', tests.methods, ({ simple, raw, model, inside, habits }, total) => {
    if (typeof simple !== 'number' || typeof raw !== 'number' || typeof model !== 'number'
      || ![simple, raw, model].every(n => Number.isFinite(n) && n <= 0)) return
    const best = Math.max(raw, model)
    const all = fields(inside), some = fields(habits), few = fields(some.inside)
    if (inside !== undefined && positive(some.total) && [all, few].every((k, i) =>
      [k.simple, k.raw, k.model].every(v => count(v, i ? some.total as number : total)))) {
      const names = { simple: 'The simple count', raw: 'The plain rate', model: 'Our model' }
      const [first, tied] = (['model', 'simple', 'raw'] as const).filter(k => ({ simple, raw, model })[k] === Math.max(simple, best))
      return [tied ? 'No, the best score was a tie' : first === 'simple' ? 'Yes, it scored highest' : `No. ${names[first!]} scored highest`,
        `Each method gave a range for the later rounds. Of ${total} defence cases, the real count fell inside ${all.model} times for our model, ${all.simple} for the simple count and ${all.raw} for the plain rate. We aimed for 9 in 10. On the ${some.total} habits alone: ${few.model}, ${few.simple} and ${few.raw}.`]
    }
    return [simple > best ? 'Yes, it scored highest' : simple === best ? 'It tied for first' : 'No, it lost',
      `${total} cases. Simple ${short(simple)}, plain ${short(raw)}, model ${short(model)}.`]
  }, PRIVATE)
  const why = 'Rounds in one match are linked, so counting them separately makes luck look less likely than it is.'
  row('Could it be luck?', '', tests.luck, ({ round, team, match }, total) => {
    if (count(round, total) && count(team, total) && count(match, total))
      return ['Habits that passed the luck check', `Of ${total} ${fallback && tests.madeUp ? 'made-up ' : ''}${total === 1 ? 'habit' : 'habits'}, ${round} by round, ${team} by team per match, ${match} by match. ${why}`]
  }, [PRIVATE[0], PRIVATE[1] + ' ' + why, ''])
  row('Do our words change if we move the doorway a little?', 'the same paths with the doorway moved.', tests.doorway, ({ advice, metres }, total) => {
    if (count(advice, total) && typeof metres === 'number' && [1, 2, 4].includes(metres))
      return [advice ? 'Yes, the advice changed' : 'No change', `${advice} of ${total} moves by ${metres} m`]
  })
  row('Does the program read an arrow like a person does?', 'drawings marked by people.', tests.arrows, ({ agreed, target }, total) => {
    if (count(agreed, total) && count(target, total) && target > 0)
      return [agreed >= target ? 'We met our goal' : 'We missed our goal', `${agreed} of ${total} drawings. Goal ${target}.`]
  }, aiCheck(file.facts))
  row('Do people act differently after new words?', 'people to try both wordings.', tests.words, ({ sameWords, newWords }, total) => {
    if (count(sameWords, total) && count(newWords, total))
      return [newWords > sameWords ? 'New words did better' : newWords < sameWords ? 'New words did worse' : 'Same score',
        `Met the goal with new words ${newWords} of ${total} times, same words ${sameWords} of ${total}.`]
  })
  row('Does one person draw the same way twice?', null, tests.samePerson,
    ({ agreements, pairs, people, rounds }) => {
      if (positive(pairs) && count(agreements, pairs) && positive(people) && positive(rounds))
        return [`${agreements} of ${pairs} pairs matched`, `Same words twice, with other rounds between. ${people} people, ${rounds} rounds.`]
    })
  row('Do two people draw the same way?', null, tests.otherPeople,
    ({ agreements, pairs, people, rounds }) => {
      if (positive(pairs) && count(agreements, pairs) && positive(people) && people >= 2 && positive(rounds))
        return [`${agreements} of ${pairs} pairs matched`, `Same words. ${people} people, ${rounds} rounds. Two arrows can differ and both be fair.`]
    })
  row('How fast can a coach see who understood it another way?', null, tests.coachTime,
    ({ withPageSeconds, withoutPageSeconds, people, rounds }) => {
      if (typeof withPageSeconds === 'number' && Number.isFinite(withPageSeconds) && withPageSeconds > 0
        && typeof withoutPageSeconds === 'number' && Number.isFinite(withoutPageSeconds) && withoutPageSeconds > 0
        && positive(people) && positive(rounds))
        return [`${withPageSeconds} seconds with this page, ${withoutPageSeconds} without`,
          `The middle time. ${people} people, ${rounds} rounds of the same kind.`]
    })
  return { headings: ['Question', 'Answer', 'Count or next step', 'Date'], rows }
}
