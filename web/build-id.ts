import type { Plugin } from 'vite'

export function buildId(id: string | undefined, status: string | null) {
  if (status?.trim()) return 'dirty'
  if (status !== null && id && /^[0-9a-f]{12}$/.test(id)) return id
  return null
}

export function buildPage(id: string | null): Plugin {
  const build = id ?? 'local'
  return {
    name: 'page-build-id',
    transformIndexHtml(_html, context) {
      const tags = [{ tag: 'meta', attrs: { name: 'build', content: build } }]
      // The server puts this script first when it serves match files. It reads the address here, because the name changes with every build.
      const season = Object.keys(context.bundle ?? {}).find(path => /^assets\/season-start-[\w-]+\.js$/.test(path))
      if (season) tags.push({ tag: 'meta', attrs: { name: 'season-start', content: '/' + season } })
      return tags
    },
    // Only the live check reads this list, so it is a file of its own and the first page stays small.
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = Object.keys(bundle).filter(path => /\.(m?js|css)$/.test(path)).map(path => '/' + path)
        this.emitFile({ type: 'asset', fileName: 'files.json', source: JSON.stringify({ build, files }) })
      },
    },
  }
}
