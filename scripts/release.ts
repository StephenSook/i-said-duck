type Commands = {
  run(args: string[], build?: string): string
  read(path: string): string
  headers(): void
  health(site: string): Promise<string>
  check(site: string, build: string): Promise<void>
  say(line: string): void
}

const wrangler = ['pnpm', '--filter', 'server', 'exec', 'wrangler']
const list = [...wrangler, 'deployments', 'list', '--json']
const buildId = /^[a-f0-9]{12}$/
const worker = /https:\/\/[\w-]+(?:\.[\w-]+)*\.workers\.dev\b/i

/** Before the first deploy Cloudflare answers with an error, not with an empty list. Its code is 10007. */
export function commandOutput(args: string[], result: { status: number | null, stdout: string, stderr: string }) {
  if (result.status === 0) return result.stdout
  if (result.status === 1 && args.join(' ') === list.join(' ') &&
    /\[code: 10007\]/.test(result.stderr + '\n' + result.stdout)) return '[]'
  throw Error('Command failed.')
}

function safeMigrations({ run, read }: Commands) {
  const dir = 'server/migrations'
  const refs = run(['git', 'for-each-ref', '--format=%(refname)', 'refs/heads/main', 'refs/remotes/origin/main']).trim()
  if (!refs) return false
  for (const ref of refs.split(/\r?\n/)) {
    if (run(['git', 'diff', '--no-renames', '--name-only', '--diff-filter=a', ref, '--', dir])) return false
  }
  const files = run(['git', 'ls-files', '--cached', '--others', '-z', '--', dir]).split('\0').filter(path => /\.sql$/i.test(path))
  return files.length > 0 && files.every(path => {
    // Remove comments and quoted values together so a quote inside a comment cannot hide a DROP.
    const sql = read(path).replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\x60[^\x60]*\x60|\[[^\]]*\]/g, ' ')
    return !/\b(DROP|RENAME)\s+(TABLE|COLUMN)\b|\bALTER\s+TABLE\b[^;]*\b(DROP|RENAME)\b/i.test(sql)
  })
}

// A deployment ID cannot be used for rollback. Refuse split traffic or uncertain ordering.
function liveVersion(raw: string): string | null {
  const rows = JSON.parse(raw)
  if (!Array.isArray(rows)) throw Error()
  if (!rows.length) return null
  if (rows.length > 1) {
    if (rows.some(row => !Number.isFinite(Date.parse(row.created_on)))) throw Error()
    rows.sort((a, b) => Date.parse(b.created_on) - Date.parse(a.created_on))
    if (Date.parse(rows[0].created_on) === Date.parse(rows[1].created_on)) throw Error()
  }
  const versions = rows[0].versions
  if (!Array.isArray(versions) || versions.length !== 1 || versions[0].percentage !== 100) throw Error()
  const id = versions[0].version_id
  if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw Error()
  return id
}

/** The server's rules for every page, then the site build's own rules for the two files that let a link open the phone apps. */
export function joinHeaders(server: string, built: string) {
  const own = built.match(/^\/\.well-known\/\S+\n(?:[ \t]+\S.*\n?)+/gm) ?? []
  return [server.trimEnd(), ...own.map(rule => rule.trimEnd())].join('\n\n') + '\n'
}

export async function release(commands: Commands, dry: boolean, address?: string) {
  const { run, say, health, check } = commands
  const stop = (line: string) => { say(line); return 1 }
  let problem = 'Could not read Git.'
  try {
    if (run(['git', 'status', '--porcelain']).trim()) return stop('Commit your changes first.')
    const build = run(['git', 'rev-parse', '--short=12', 'HEAD']).trim()
    if (!buildId.test(build)) return stop('Could not read the build ID.')
    problem = 'Could not check migrations against main.'
    if (!safeMigrations(commands)) return stop('Check main. Keep old migrations unchanged and add a file without drops or renames.')
    problem = 'Check package.json and run pnpm check locally.'
    const walk = Object.hasOwn(JSON.parse(commands.read('package.json')).scripts, 'walk:live')
    run(['pnpm', 'check'], build)
    commands.headers()
    say('Local checks passed for ' + build + '.')
    if (dry) {
      problem = 'The server does not pack. Run pnpm --filter server exec wrangler deploy --dry-run.'
      run([...wrangler, 'deploy', '--dry-run', '--var', 'BUILD_ID:' + build], build)
      say('Dry run complete. The server packs. Nothing was sent.')
      return 0
    }

    problem = 'Could not find one live version. Check the Worker deployments.'
    const version = liveVersion(run(list))
    let site = address?.replace(/\/$/, '') ?? ''
    let old = ''
    if (version) {
      if (!site || site.match(worker)?.[0] !== site) return stop('Set LIVE_URL to the current workers.dev site.')
      problem = 'Could not read the old build. Check LIVE_URL and /api/health.'
      old = await health(site)
      if (!buildId.test(old)) return stop(problem)
      say('Saved the version for build ' + old + '.')
    } else say('First deploy. No earlier version.')

    problem = 'Database update failed. Check the migrations before trying again.'
    run([...wrangler, 'd1', 'migrations', 'apply', 'i-said-duck', '--remote'])
    say('Database update passed.')
    problem = 'Deploy failed. Live build unconfirmed. Check Worker deployments and /api/health.'
    let reported: string | undefined
    try {
      reported = run([...wrangler, 'deploy', '--var', 'BUILD_ID:' + build], build).match(worker)?.[0]
    } catch {
      // The build can be live although its reply was lost. The host's own list decides.
      if (liveVersion(run(list)) === version) return stop('Deploy failed. ' + (version ? 'Build ' + old + ' is still live.' : 'Nothing is live.'))
      say('The deploy command failed, but a new version is live. Checking it.')
      reported = site
    }
    if (!version) site = reported ?? ''

    let step = 'Address check'
    const verify = async (target: string) => {
      step = 'Live check'
      await check(site, target)
      if (walk) {
        step = 'Live walk'
        run(['pnpm', 'walk:live', site])
      }
    }
    const reportHealth = async () => {
      const id = site && await health(site).catch(() => '')
      say('Live build unconfirmed. ' + (buildId.test(id) ? 'Health reports ' + id + '.' : 'Check /api/health by hand.'))
    }
    try {
      if (!site || reported !== site) throw Error()
      await verify(build)
      say(walk ? 'Live check and walk passed.' : 'Live check passed.')
      say('Live build ' + build + '.')
      return 0
    } catch {
      say(step + ' failed for ' + build + '.')
    }

    if (!version) {
      say('This is the first deploy. Nothing to restore.')
      await reportHealth()
      return stop('To take the site down, run ' + wrangler.join(' ') + ' delete')
    }
    const rollback = [...wrangler, 'rollback', version, '--yes', '--message']
    try {
      step = 'Rollback'
      run([...rollback, 'Live check failed for ' + build])
      await verify(old)
      say('Restored and checked. Live build ' + old + '. The database kept its changes.')
    } catch {
      say(step + ' failed during recovery. The database kept its changes. Check Worker deployments.')
      await reportHealth()
      say('If needed, run ' + rollback.join(' ') + ' "Restore previous build"')
      say('Then run node scripts/check_live.ts "$LIVE_URL" --build ' + old)
    }
    return 1
  } catch {
    return stop(problem)
  }
}
