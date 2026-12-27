// Merged is not live. This opens the served site and looks for the new build.
//   node scripts/check_live.ts <address> [--build <id>] [--text "words that must be in the served page or its files"]
export {} // makes this file a module

const args = process.argv.slice(2)
const option = (name: string) => { const at = args.indexOf(name); return at >= 0 ? args.splice(at, 2)[1] : undefined }
const build = option('--build')
const text = option('--text')
const site = args[0]
if (!site) { console.log('say which address to open'); process.exit(1) }

const get = async (path: string) => {
  const reply = await fetch(new URL(path, site), { signal: AbortSignal.timeout(15_000), headers: { 'cache-control': 'no-cache' } })
  return { status: reply.status, robots: reply.headers.get('x-robots-tag') ?? '', body: await reply.text() }
}
const faults: string[] = []
const need = (ok: boolean, fault: string) => { if (!ok) faults.push(fault) }
try {
  const page = await get('/')
  need(page.status === 200 && page.body.includes('<title>I Said Duck</title>'), `the page answered ${page.status} without our title`)
  need(page.robots.includes('noindex'), 'the page does not tell search engines to stay away')
  const files = [...page.body.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]!)
  need(files.length > 0, 'the page links no scripts')
  const parts = await Promise.all(files.map(get))
  parts.forEach((part, i) => need(part.status === 200 && !part.body.startsWith('<!doctype'), `${files[i]} is missing`))
  if (text) need([page, ...parts].some((part) => part.body.includes(text)), `"${text}" is not in the served page or its files`)
  const health = await get('/api/health')
  need(health.status === 200, `health answered ${health.status}`)
  const live = (JSON.parse(health.body) as { build?: string }).build
  need(!!live, 'health gives no build id')
  if (build) need(live === build, `the live build is ${live}, not ${build}`)
  if (!faults.length) console.log(`live ok: build ${live}, ${files.length} files opened`)
} catch (e) {
  faults.push(`could not open the site: ${e instanceof Error ? e.message : String(e)}`)
}
if (faults.length) console.log(faults.join('\n'))
process.exitCode = faults.length ? 1 : 0
