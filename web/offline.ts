import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

// Only Vite output and these public files. Never learn an address from a visit.
export const offline: Plugin = {
  name: 'offline-solo',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const files: Record<string, string> = {}
      const add = (path: string, bytes: string | Uint8Array) => {
        files[path] = 'sha256-' + hash('sha256', bytes, 'base64')
      }
      for (const [name, file] of Object.entries(bundle)) {
        if (name === 'index.html' && file.type === 'asset') add('/', file.source)
        if (!/^assets\/[\w.-]+-[\w-]{8}\.(?:js|css|svg|webp|json)$/.test(name)) continue
        // The recording is requested only when someone presses its button.
        if (name.startsWith('assets/clips-') && name.endsWith('.json')) continue
        if (name.endsWith('.json') && (file.type !== 'asset' ||
          !file.originalFileNames.some(path => path.startsWith('../content/made-up/')))) continue
        add('/' + name, file.type === 'chunk' ? file.code : file.source)
      }
      if (!files['/']) throw Error('Missing offline start page')
      for (const name of ['duck.svg', 'fonts/nunito.woff2', 'fonts/title.woff2', 'fonts/jetbrains-mono.woff2'])
        add('/' + name, readFileSync(new URL('./public/' + name, import.meta.url)))
      const manifest = JSON.stringify(files, Object.keys(files).sort())
      const source = worker(process.env.OFFLINE_SOLO === 'off' ? '' : manifest)
      this.emitFile({ type: 'asset', fileName: 'offline.js', source })
    },
  },
}

function worker(manifest: string) {
  const version = manifest && 'duck-solo-' + hash('sha256', manifest)
  const cleanup = `
const version = ${JSON.stringify(version)}
async function activate() {
  for (const key of await caches.keys())
    if (key.startsWith('duck-solo-') && key !== version) await caches.delete(key)
  if (version) await self.clients.claim()
  else await self.registration.unregister()
}
self.addEventListener('activate', event => event.waitUntil(activate()))
`
  if (!manifest) return cleanup + "self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))"

  // One atomic install. A redirect, a partial deploy or an HTML fallback cannot replace a working set.
  return cleanup + String.raw`
const files = new Map(Object.entries(${manifest}).map(([path, integrity]) => [self.location.origin + path, integrity]))
self.addEventListener('install', event => {
  const requests = Array.from(files, ([url, integrity]) => new Request(url, {
    integrity, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-cache', priority: 'low'
  }))
  event.waitUntil(caches.open(version).then(cache => cache.addAll(requests)))
})
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  let fallback = request
  if (!files.has(request.url)) {
    if (request.mode !== 'navigate' || url.origin !== self.location.origin) return
    const practice = url.pathname === '/' && /^\?(practice|habit=[\w-]+|recording=[\w-]+)$/.test(url.search)
    if (!practice && !(url.pathname === '/together' && !url.search)) return
    fallback = self.location.origin + '/'
  }
  // A name with a hash never changes, so only the page itself is asked for again.
  const fresh = url.pathname.startsWith('/assets/') ? {} : { cache: 'no-cache' }
  event.respondWith(fetch(request, fresh).catch(() => caches.match(fallback, { cacheName: version, ignoreVary: true })))
})
`
}
