import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { HtmlTagDescriptor } from 'vite'

const title = 'I Said Duck'
const description = 'A coach sees where five players would go after reading one sentence. If the arrows show different plans, she can change the words and try again.'

const app = 'com.stephensookra.isaidduck'
const relation = 'delegate_permission/common.handle_all_urls'

function associations(out: string, apple: unknown, android: unknown) {
  if (typeof apple !== 'string' || (apple && !/^[A-Z0-9]{10}$/.test(apple))) {
    throw Error('In web/site.json, use 10 capital letters or digits for appleAppIdPrefix, or leave it empty.')
  }
  if (typeof android !== 'string' || (android && !/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/i.test(android))) {
    throw Error('In web/site.json, use 32 hex pairs separated by colons for androidCertificateFingerprint, or leave it empty.')
  }
  if (!apple && !android) return
  const folder = join(out, '.well-known')
  mkdirSync(folder, { recursive: true })
  let headers = ''
  function write(name: string, data: unknown) {
    writeFileSync(join(folder, name), JSON.stringify(data) + '\n')
    headers += `/.well-known/${name}\n  Content-Type: application/json\n`
  }
  if (apple) write('apple-app-site-association', {
    applinks: { details: [{ appIDs: [`${apple}.${app}`], components: [{ '/': '/play' }] }] },
  })
  if (android) write('assetlinks.json', [{
    relation: [relation],
    target: { namespace: 'android_app', package_name: app, sha256_cert_fingerprints: [android.toUpperCase()] },
    relation_extensions: { [relation]: {
      dynamic_app_link_components: [{ '/': '/play' }, { '/': '*', exclude: true }],
    } },
  }])
  writeFileSync(join(out, '_headers'), headers)
}

function publicAddress(text: string, out: string): string | null {
  const invalid = new Error('In web/site.json, set "address" to null or an https address with nothing after the host name.')
  let site: unknown
  try { site = JSON.parse(text) } catch { throw invalid }
  if (!site || typeof site !== 'object' || !('address' in site) || Object.keys(site).some(key =>
    !['address', 'appleAppIdPrefix', 'androidCertificateFingerprint'].includes(key))) throw invalid
  const { address } = site
  if (address !== null) {
    if (typeof address !== 'string' || !/^https:\/\/[^/]/.test(address) || /[\s\\?#"<>]|\/$/.test(address)) throw invalid
    const url = URL.parse(address)
    if (!url || url.username || url.password || url.pathname !== '/') throw invalid
  }
  associations(out, 'appleAppIdPrefix' in site ? site.appleAppIdPrefix : '',
    'androidCertificateFingerprint' in site ? site.androidCertificateFingerprint : '')
  return address
}

export function siteTags(text: string, out = join(import.meta.dirname, 'dist')): HtmlTagDescriptor[] {
  const address = publicAddress(text, out)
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
