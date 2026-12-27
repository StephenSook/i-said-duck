/** Says which step failed and what kind of error it was, and never the error's own words, because those can hold a drawing or a sentence. */
export function logFailure(step: string, e: unknown) {
  const { name, message } = e instanceof Error ? e : { name: 'unknown', message: '' }
  const kinds = message.match(/\b(?:D1|SQLITE)_[A-Z_]{2,30}\b|no such table/g) ?? []
  // eslint-disable-next-line no-console -- the one log line the server writes
  console.error(`failed: ${step} | ${[/^\w{1,40}$/.test(name) ? name : 'unknown', ...new Set(kinds)].join(' ')}`)
}
/** Remembers which step an error came from, so the answer to the phone and the log can both be made in one place. */
export class StepFailed extends Error {
  constructor(readonly step: string, override readonly cause: unknown) { super(step) }
}
export async function during<T>(step: string, work: () => Promise<T>): Promise<T> {
  try { return await work() } catch (e) { throw new StepFailed(step, e) }
}
