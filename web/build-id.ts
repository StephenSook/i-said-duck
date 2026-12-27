export function buildId(id: string | undefined, status: string | null) {
  if (status?.trim()) return 'dirty'
  if (status !== null && id && /^[0-9a-f]{12}$/.test(id)) return id
  return null
}

export function buildPage(id: string | null) {
  return {
    name: 'page-build-id',
    transformIndexHtml(_html?: string, context?: { bundle?: object }) {
      const tags = [{ tag: 'meta', attrs: { name: 'build', content: id ?? 'local' } }]
      // Scripts for pages opened later have no script tag in index.html.
      const files = Object.keys(context?.bundle ?? {}).filter(path => /\.(m?js|css)$/.test(path))
      if (files.length) tags.push({ tag: 'meta', attrs: { name: 'build-files', content: files.map(path => '/' + path).join(' ') } })
      return tags
    },
  }
}
