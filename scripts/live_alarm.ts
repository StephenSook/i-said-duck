// Opens, repeats and closes the two alarms. An alarm is an issue that names both of us, so GitHub emails it.
//   node scripts/live_alarm.ts site <result of the robot job>
//   node scripts/live_alarm.ts robot      asks GitHub when the robot last finished its work
import { execFileSync } from 'node:child_process'

const HOUR = 3_600_000
/** GitHub starts timed jobs late or skips them, often several in a row. So missed starts are not an alarm, three silent hours are. */
export const SILENT_HOURS = 3
export const REMIND_HOURS = 6

export type Issue = { number: number, title: string, updated_at: string }
export type Run = { id: number, updated_at: string }

export function step(open: Issue | undefined, bad: boolean, now: number): 'open' | 'remind' | 'close' | 'nothing' {
  if (!bad) return open ? 'close' : 'nothing'
  if (!open) return 'open'
  return now - Date.parse(open.updated_at) >= REMIND_HOURS * HOUR ? 'remind' : 'nothing'
}

/** A robot whose own alarm job broke counts as stopped, because it can tell nobody. */
export function stopped(runs: Run[], alarmWorked: (id: number) => boolean, now: number) {
  const recent = runs.filter(run => now - Date.parse(run.updated_at) < SILENT_HOURS * HOUR)
  return !recent.some(run => alarmWorked(run.id))
}

const words = {
  site: {
    title: 'Live robot: the site did not pass',
    bad: 'The robot could not finish the solo path or the six-seat round on the live site, two times in a row.',
    good: 'The robot finished its walk on the live site again.',
  },
  robot: {
    title: 'Live robot: the robot stopped',
    bad: `The live robot has not finished its work in the last ${SILENT_HOURS} hours. Nobody is checking the live site.`,
    good: 'The live robot is working again.',
  },
}

const gh = (...args: string[]) => execFileSync('gh', ['api', ...args], { encoding: 'utf8' })

function robotStopped(now: number) {
  const { ROBOT: file = 'live-robot.yml', BRANCH: branch = 'main' } = process.env
  try {
    const { workflow_runs: runs } = JSON.parse(gh(`repos/{owner}/{repo}/actions/workflows/${file}/runs?status=completed&per_page=20&branch=${encodeURIComponent(branch)}`)) as { workflow_runs: Run[] }
    return stopped(runs, id => {
      const { jobs } = JSON.parse(gh(`repos/{owner}/{repo}/actions/runs/${id}/jobs`)) as { jobs: { name: string, conclusion: string }[] }
      return jobs.some(job => job.name === 'alarm' && job.conclusion === 'success')
    }, now)
  } catch {
    // A robot that cannot be found is a robot that stopped.
    return true
  }
}

function main([kind, result]: string[]) {
  if (kind !== 'site' && kind !== 'robot' || kind === 'site' && !result) throw Error('Say site and a result, or robot.')
  const now = Date.now()
  const bad = kind === 'site' ? result !== 'success' : robotStopped(now)
  const test = process.env.GITHUB_EVENT_NAME === 'pull_request' ? ' (test)' : ''
  const title = words[kind].title + test
  const run = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  const body = `@pravinireri @StephenSook ${words[kind][bad ? 'bad' : 'good']}\n\n${test ? 'This is a test from a pull request.\n\n' : ''}What ran: ${run}`
  const issues = JSON.parse(gh('repos/{owner}/{repo}/issues?state=open&per_page=100&creator=github-actions[bot]')) as Issue[]
  const open = issues.find(issue => issue.title === title)
  const next = step(open, bad, now)
  if (next === 'open') gh('repos/{owner}/{repo}/issues', '-f', 'title=' + title, '-f', 'body=' + body)
  if (next === 'remind' || next === 'close') gh(`repos/{owner}/{repo}/issues/${open!.number}/comments`, '-f', 'body=' + body)
  if (next === 'close') gh(`repos/{owner}/{repo}/issues/${open!.number}`, '-X', 'PATCH', '-f', 'state=closed')
  console.log(`${title}: ${bad ? 'bad' : 'good'}, ${next}`)
}

if (import.meta.main) main(process.argv.slice(2))
