// node scripts/check_live.ts <address> --build <id> [--text "words to find"]
import { routes } from '../web/e2e/robot/audit.ts'

class Fault extends Error {}
class Late extends Fault {}

async function get(site: string, path: string, until: number, expected = 200) {
  const url = new URL(path, site)
  if (url.origin !== new URL(site).origin) throw new Fault('A file points outside the site.')
  const remaining = Math.ceil(until - performance.now())
  if (remaining <= 0) throw new Late('The site took too long.')
  let reply: Response, body: string
  try {
    reply = await fetch(url, {
      signal: AbortSignal.timeout(Math.min(15_000, remaining)), redirect: 'manual',
      headers: { 'cache-control': 'no-cache' },
    })
    body = await reply.text()
  } catch {
    throw new Late('Could not read the site.')
  }
  const status = reply.status
  if (status !== expected) {
    if ([404, 408, 429].includes(status) || status >= 500) throw new Late('Waiting for a file or page.')
    throw new Fault('Unexpected HTTP status ' + status + '.')
  }
  const type = reply.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  return { body, type, robots: reply.headers.get('x-robots-tag') ?? '' }
}

async function json(site: string, path: string, until: number, status: number) {
  const { type, body } = await get(site, path, until, status)
  return parse(path, type, body)
}

function parse(path: string, type: string | undefined, body: string) {
  if (type !== 'application/json') throw new Fault(path + ' needs a JSON reply.')
  try { return JSON.parse(body) } catch { throw new Fault(path + ' gave broken JSON.') }
}

export async function healthBuild(site: string, until = performance.now() + 15_000): Promise<string> {
  const id = (await json(site, '/api/health', until, 200))?.build
  if (typeof id !== 'string' || !/^[a-f0-9]{12}$/.test(id)) throw new Fault('Health gave no valid build ID.')
  return id
}

const attr = (tag: string, key: string) => tag.match(new RegExp('\\s' + key + '\\s*=\\s*["\']([^"\']*)["\']', 'i'))?.[1]

const buildTags = (html: string) => (html.replace(/<!--[\s\S]*?-->/g, '').match(/<meta\b[^>]*>/gi) ?? [])
  .filter(tag => attr(tag, 'name') === 'build').map(tag => attr(tag, 'content'))

/** While a new build spreads, the one before it can answer. A file that it does not have, it answers with its page. */
function spreading(type: string | undefined, body: string, build: string) {
  const other = type === 'text/html' ? buildTags(body)[0] : undefined
  if (other && other !== build) throw new Late('A file has a different build.')
}

async function inspect(site: string, build: string, until: number, text?: string) {
  const assets = new Map<string, string>()
  const parts: string[] = []
  const pages = routes.map(async path => {
    const { type, body: html, robots } = await get(site, path, until)
    const body = html.replace(/<!--[\s\S]*?-->/g, '')
    if (type !== 'text/html' || !body.includes('<title>I Said Duck</title>')) throw new Fault(path + ' needs our page title.')
    if (path === '/' && !robots.includes('noindex')) throw new Fault('The home page needs noindex.')
    const tags = buildTags(html)
    if (tags.length !== 1 || !tags[0]) throw new Fault(path + ' needs one build ID.')
    if (tags[0] !== build) throw new Late(path + ' has a different build.')
    parts.push(body)
    let script = false
    for (const [tag, kind] of body.matchAll(/<(script|link)\b[^>]*>/gi)) {
      const src = kind!.toLowerCase() === 'script' ? attr(tag, 'src') : undefined
      if (src) { script = true; assets.set(src, 'script') }
      const href = attr(tag, 'href')
      if (href && (attr(tag, 'rel') === 'stylesheet' || /\.css(?:[?#]|$)/i.test(href))) assets.set(href, 'style')
      if (href && (attr(tag, 'rel') === 'modulepreload' || /\.m?js(?:[?#]|$)/i.test(href))) assets.set(href, 'script')
    }
    if (!script) throw new Fault(path + ' links no scripts.')
  })
  const api = healthBuild(site, until).then(id => {
    if (id !== build) throw new Late('Health has a different build.')
  })
  const icon = get(site, '/duck.svg', until).then(({ type, body }) => {
    if (type !== 'image/svg+xml' || !/^\s*<svg\b/i.test(body)) throw new Fault('The duck icon is missing.')
  })
  // Scripts for pages opened later have no script tag in index.html.
  const list = get(site, '/files.json', until).then(({ type, body }) => {
    spreading(type, body, build)
    const { build: id, files } = parse('/files.json', type, body) ?? {}
    if (id !== build) throw new Late('The list of files has a different build.')
    if (!Array.isArray(files) || !files.length || !files.every(f => typeof f === 'string')) throw new Fault('The list of files is empty.')
    for (const file of files) assets.set(file, file.endsWith('.css') ? 'style' : 'script')
  })
  await together([...pages, api, icon, list, json(site, '/api/no-such-route', until, 404)])
  await together([...assets].map(async ([path, kind]) => {
    const { type, body } = await get(site, path, until)
    spreading(type, body, build)
    const correct = kind === 'style' ? type === 'text/css' : type === 'text/javascript' || type === 'application/javascript'
    if (!correct || !body.trim() || body.trimStart().startsWith('<')) throw new Fault('A ' + kind + ' file is empty, HTML or the wrong type.')
    parts.push(body)
  }))
  if (text && !parts.some(body => body.includes(text))) throw new Fault('The requested words are missing.')
}

// One late file must not hide a permanent fault in another reply.
async function together(tasks: Promise<unknown>[]) {
  const errors = (await Promise.allSettled(tasks)).filter(r => r.status === 'rejected')
  if (errors.length) throw (errors.find(r => !(r.reason instanceof Late)) ?? errors[0]!).reason
}

export async function checkLive(site: string, build: string, text?: string, waitMs = 0) {
  const until = performance.now() + (waitMs || 60_000)
  for (;;) {
    try { return await inspect(site, build, until, text) } catch (error) {
      const left = until - performance.now()
      if (!(error instanceof Late) || !waitMs || left <= 0) throw error
      await new Promise(resolve => setTimeout(resolve, Math.min(3000, Math.ceil(left))))
      if (performance.now() >= until) throw error
    }
  }
}

/** After a deploy, old servers still answer now and then for about a quarter of a minute. The site must give the new build for 20 seconds without a break. */
export async function checkSteady(site: string, build: string, waitMs = 120_000, steadyMs = 20_000) {
  const until = performance.now() + waitMs
  let since: number | undefined
  for (;;) {
    try {
      await inspect(site, build, performance.now() + 15_000)
      since ??= performance.now()
      if (performance.now() - since >= steadyMs) return
    } catch (error) {
      if (!(error instanceof Late) || performance.now() >= until) throw error
      since = undefined
    }
    if (performance.now() >= until) throw new Late('Two builds keep taking turns.')
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
}

export async function main(args: string[], say: (line: string) => void) {
  const option = (name: string) => {
    const at = args.indexOf(name)
    return at >= 0 ? args.splice(at, 2)[1] : undefined
  }
  const build = option('--build')
  const text = option('--text')
  const site = args[0]
  if (!site || !build || !/^[a-f0-9]{12}$/.test(build) || args.length !== 1) {
    say('Give the site address and --build with its 12 digit Git ID.')
    return 1
  }
  try {
    await checkLive(site, build, text)
    say('Live build ' + build + ' passed.')
    return 0
  } catch (error) {
    say(error instanceof Fault ? error.message : 'Could not check the site.')
    return 1
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2), console.log)
