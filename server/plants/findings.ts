// Tells a check that found something from a check that crashed or ran out of time.
const NAMED: Record<string, RegExp> = { lint: /no-restricted-(imports|syntax)/, 'leak scan': /^leak scan: \d+ found/m }

type Report = { testResults: { status: string; assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] }
/** What the check found, by name, so a person can see that the leak was the reason. Empty means it broke for another reason. */
export function findings(name: string, text: string, report: string | null): string[] {
  const named = NAMED[name]
  if (named) return named.test(text) ? [''] : []
  if (!report) return []
  const files = (JSON.parse(report) as Report).testResults
  if (files.some((f) => f.status === 'failed' && !f.assertionResults.some((t) => t.status === 'failed'))) return []
  return files.flatMap((f) => f.assertionResults)
    .filter((t) => t.status === 'failed' && !t.failureMessages.every((m) => /(Test|Hook) timed out in/.test(m))).map((t) => t.fullName)
}
