// pnpm data:push --from FOLDER --bucket NAME --dry-run. Only --send can start Wrangler.
import { spawnSync } from 'node:child_process'
import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { privateNames, roomRounds, scanText } from './leak_scan.ts'
import { checkedSeason, insideRepo, Refusal } from './pack_season.ts'

type Commands = { run(args: string[], input: Buffer): void; say(line: string): void }

function prepare(args: string[]) {
  const { values: { from, bucket, names, 'dry-run': dry, send } } = parseArgs({
    args, options: {
      from: { type: 'string' }, bucket: { type: 'string' }, names: { type: 'string' },
      'dry-run': { type: 'boolean' }, send: { type: 'boolean' },
    },
  })
  if (!from || !bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !!dry === !!send)
    throw new Refusal('Use --from FOLDER --bucket NAME and either --dry-run or --send.')

  const version = basename(resolve(from))
  const nested = join(from, 'season')
  if (!lstatSync(from).isDirectory() || !lstatSync(nested).isDirectory()) throw new Refusal('Choose a packed season folder.')
  const { files, madeUp } = checkedSeason(from, version)
  const paths = [...readdirSync(from).filter(name => name !== 'season'), ...readdirSync(nested).map(name => 'season/' + name)]
  if (paths.length !== files.size || paths.some(path => !files.has(path)))
    throw new Refusal('Choose a folder with only the nine season files.')
  if (!madeUp && insideRepo(realpathSync(from))) throw new Refusal('Keep match files outside the repo.')
  const list = madeUp && names === undefined ? [] : privateNames(names)
  if (typeof list === 'string') throw new Refusal('Use --names with a nonempty list outside the repo.')
  const rounds = roomRounds()
  // The folder name becomes part of a public address. Read it with its joins open too, the way the leak scan reads a file name.
  if ([version, version.replace(/[_-]/g, ' ')].some(name => scanText('version', name, list).length) || rounds.some(id => version.includes(id)))
    throw new Refusal('Choose a neutral version name.')
  for (const [name, bytes] of files) {
    const raw = new TextDecoder().decode(bytes)
    // Check both the uploaded text and what a browser reads after decoding escapes.
    const text = raw + '\n' + JSON.stringify(JSON.parse(raw))
    // Only the public season can carry a checked match flag. Repo and app scans still forbid it.
    const faults = scanText(name, text, list)
    if (faults.some(f => madeUp || f.rule !== 'answers not marked made up') || rounds.some(id => text.includes(id)))
      throw new Refusal('Check ' + name + ' for private data.')
  }
  return { files, version, bucket, dry }
}

export function pushSeason(args: string[], { run, say }: Commands) {
  let plan
  try { plan = prepare(args) } catch (error) {
    say(error instanceof Refusal ? error.message : 'Check the season folder and command options.')
    return 1
  }
  const { files, version, bucket, dry } = plan
  for (const [name, bytes] of files) {
    const path = 'solo/' + version + '/' + name
    say(path + ' ' + bytes.length + ' bytes')
    if (dry) continue
    try {
      run(['pnpm', '--filter', 'server', 'exec', 'wrangler', 'r2', 'object', 'put', bucket + '/' + path,
        '--remote', '--pipe', '--content-type', 'application/json', '--cache-control', 'no-store'], bytes)
    } catch {
      say('Upload stopped at ' + name + '. Check the bucket before retrying. Keep this version off.')
      return 1
    }
  }
  say(dry ? 'Dry run complete. Nothing was sent.' : 'Season files sent.')
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = pushSeason(process.argv.slice(2), {
    say: console.log,
    run(args, input) {
      const result = spawnSync(args[0]!, args.slice(1), {
        input, stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
      })
      if (result.error || result.status !== 0) throw Error()
    },
  })
}
