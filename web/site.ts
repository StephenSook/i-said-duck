import type { HtmlTagDescriptor } from 'vite'

const title = 'I Said Duck'
const description = 'A coach sees where five players would go after reading one sentence. If the arrows show different plans, she can change the words and try again.'

function publicAddress(text: string): string | null {
  const invalid = new Error('In web/site.json, set only "address" to null or an https address with no slash at the end.')
  let site: unknown
  try { site = JSON.parse(text) } catch { throw invalid }
  if (!site || typeof site !== 'object' || !('address' in site) || Object.keys(site).length !== 1) throw invalid
  const { address } = site
  if (address === null) return null
  if (typeof address !== 'string' || !/^https:\/\/[^/]/.test(address) || /[\s\\?#"<>]|\/$/.test(address)) throw invalid
  const url = URL.parse(address)
  if (!url || url.username || url.password || (url.pathname !== '/' && url.pathname.endsWith('/'))) throw invalid
  return address
}

export function siteTags(text: string): HtmlTagDescriptor[] {
  const address = publicAddress(text)
  const meta = (name: string, content: string) => ({ tag: 'meta', attrs: { name, content } })
  const og = (property: string, content: string) => ({ tag: 'meta', attrs: { property: `og:${property}`, content } })
  const tags: HtmlTagDescriptor[] = [meta('description', description), og('title', title), og('description', description), og('type', 'website')]
  if (address) {
    const image = `${address}/share.png`
    const alt = 'Same words. Five ways. A coach holds a wire that splits into five plugs.'
    tags.push(
      { tag: 'link', attrs: { rel: 'canonical', href: address } },
      og('url', address), og('image', image), og('image:alt', alt),
      meta('twitter:card', 'summary_large_image'), meta('twitter:title', title), meta('twitter:description', description),
      meta('twitter:image', image), meta('twitter:image:alt', alt),
    )
  }
  return tags.map(tag => ({ ...tag, injectTo: 'head' }))
}
