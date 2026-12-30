type Count = { caught: number; total: number }
type Round = { leaks: Count; views: Count; overall: Count }

export type LeakCounts = { date: string; first: Round; second: Round }

type Plant = { id: string; first: 'caught' | 'missed'; second: 'caught' | 'missed' }

const mismatch = () => { throw new Error('Plant table counts do not match the count sentences above it.') }

export function leakCounts(readme: string): LeakCounts {
  const firstLine = /\*\*First count, (.+?), on commit [^:]+: (\d+) of (\d+) leaks caught, (\d+) of (\d+) ways to break `viewFor` caught\.\*\*/.exec(readme)
  const secondLine = /\*\*Second count, the same day, on commit [^:]+: (\d+) of (\d+) and (\d+) of (\d+)\.\*\*/.exec(readme)
  if (!firstLine || !secondLine) throw new Error('Could not read the planted leak count sentences.')

  const lines = readme.split(/\r?\n/)
  const header = lines.findIndex(line => /^Plant \| What it does \| First count \| Second count$/.test(line.trim()))
  if (header < 0) mismatch()
  const plants: Plant[] = []
  for (const line of lines.slice(header + 2)) {
    if (!line.includes('|')) break
    const cells = line.split('|').map(cell => cell.trim())
    if (cells.length !== 4) mismatch()
    if (cells.every(cell => /^:?-{3,}:?$/.test(cell))) continue
    const [id, , first, second] = cells as [string, string, string, string]
    const clean = (status: string) => status.replaceAll('*', '')
    if (!/^(?:[SWFD]\d+|V\d+)$/.test(id) || !['caught', 'missed'].includes(clean(first)) || !['caught', 'missed'].includes(clean(second))) mismatch()
    plants.push({ id, first: clean(first) as Plant['first'], second: clean(second) as Plant['second'] })
  }

  const count = (rows: Plant[], round: 'first' | 'second'): Count => ({
    caught: rows.filter(row => row[round] === 'caught').length,
    total: rows.length,
  })
  const round = (name: 'first' | 'second'): Round => {
    const leaks = count(plants.filter(row => !row.id.startsWith('V')), name)
    const views = count(plants.filter(row => row.id.startsWith('V')), name)
    return { leaks, views, overall: { caught: leaks.caught + views.caught, total: leaks.total + views.total } }
  }
  const first = round('first')
  const second = round('second')
  const matches = (actual: Round, leaksCaught: string, leaksTotal: string, viewsCaught: string, viewsTotal: string) =>
    actual.leaks.caught === Number(leaksCaught) && actual.leaks.total === Number(leaksTotal) &&
    actual.views.caught === Number(viewsCaught) && actual.views.total === Number(viewsTotal)
  if (!matches(first, firstLine[2]!, firstLine[3]!, firstLine[4]!, firstLine[5]!) ||
      !matches(second, secondLine[1]!, secondLine[2]!, secondLine[3]!, secondLine[4]!)) mismatch()

  return { date: firstLine[1]!, first, second }
}
