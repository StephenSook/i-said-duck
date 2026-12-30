// Fails when CI ran fewer jobs than we expect, or when any of them did not pass.
//   In CI:            NEEDS='${{ toJSON(needs) }}' node scripts/check_jobs.ts
//   After a merge:    node scripts/check_jobs.ts --commit <sha>     reads GitHub for that exact commit
import { execFileSync } from 'node:child_process'

/** Every job that must run. Add a job here and in ci.yml together. */
export const EXPECTED = ['check', 'attack', 'browser', 'browsers', 'look', 'robot', 'history', 'python', 'spec', 'android', 'ios', 'rust', 'bridges']

export function faultsIn(results: Record<string, string>, expected = EXPECTED): string[] {
  const missing = expected.filter((job) => !(job in results)).map((job) => `${job} did not run`)
  const bad = Object.entries(results)
    .filter(([, result]) => result !== 'success')
    .map(([job, result]) => result === 'missing' ? `${job} did not run` : `${job} ended as ${result || 'still running'}`)
  return [...missing, ...bad]
}

function fromGitHub(commit: string): Record<string, string> {
  const gh = (path: string, pick: string) => execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/${path}`, '--jq', pick], { encoding: 'utf8' }).trim()
  const sha = execFileSync('git', ['rev-parse', commit], { encoding: 'utf8' }).trim()
  const run = gh(`runs?head_sha=${sha}`, '[.workflow_runs[] | select(.name == "ci")][0].id // empty')
  if (!run) return {}
  console.log(`commit ${sha.slice(0, 7)}, run ${run}`)
  return joinParts(JSON.parse(gh(`runs/${run}/jobs?per_page=100`, '[.jobs[] | [.name, .conclusion // ""]]')) as [string, string][])
}

/** GitHub names the parts of a split job "browser (1)", "browser (2)". The job passed only when every part did. */
export function joinParts(jobs: [string, string][]): Record<string, string> {
  const out: Record<string, string> = {}
  const names = new Set(jobs.map(([name]) => name))
  for (const [job, parts] of Object.entries({ browser: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], look: ['laptop', 'phone', 'small-phone'], robot: ['laptop', 'phone', 'small-phone', 'play'] })) {
    for (const part of parts) {
      const name = job + ' (' + part + ')'
      if (!names.has(name)) out[name] = 'missing'
    }
  }
  for (const [name, result] of jobs) {
    const job = name.replace(/ \(.*\)$/, '')
    if (out[job] === undefined || out[job] === 'success') out[job] = result
  }
  return out
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/check_jobs.ts')) {
  const at = process.argv.indexOf('--commit')
  const results = at > 0
    ? fromGitHub(process.argv[at + 1] ?? 'HEAD')
    : Object.fromEntries(Object.entries(JSON.parse(process.env.NEEDS || '{}') as Record<string, { result: string }>).map(([job, r]) => [job, r.result]))
  const faults = faultsIn(results)
  console.log(faults.length ? faults.join('\n') : `jobs ok, ${Object.keys(results).length} ran and passed`)
  process.exitCode = faults.length ? 1 : 0
}
