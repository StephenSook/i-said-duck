import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { siteTags } from './site.ts'

const file = (path: string) => readFileSync(new URL(path, import.meta.url))

test('a private build has the same description and title but no public address', () => {
  const tags = siteTags('{"address":null}')
  const description = tags.find(tag => tag.attrs?.name === 'description')?.attrs?.content
  expect(description).toMatch(/^.{1,150}$/)
  expect(tags.map(tag => tag.attrs)).toEqual(expect.arrayContaining([
    { property: 'og:title', content: 'I Said Duck' },
    { property: 'og:description', content: description },
    { property: 'og:type', content: 'website' },
  ]))
  expect(JSON.stringify(tags)).not.toMatch(/https?:|canonical|og:url|og:image|twitter:/)
})

test('a public build shares the full address and picture', () => {
  const address = 'https://example.test'
  const tags = siteTags(JSON.stringify({ address }))
  expect(tags.map(tag => tag.attrs)).toEqual(expect.arrayContaining([
    { rel: 'canonical', href: address },
    { property: 'og:url', content: address },
    { property: 'og:image', content: `${address}/share.png` },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:image', content: `${address}/share.png` },
  ]))
})

test('bad site files stop the build with instructions', () => {
  for (const text of ['{', '{}', 'null', '[]', '{"address":null,"other":1}',
    ...[false, 3, '', 'http://example.test', 'https://', 'https://example.test/', 'https://example.test/duck', 'https://example.test?x',
      'https://me@example.test', 'https://example.test#x', 'https:///example.test', ' https://example.test'].map(address => JSON.stringify({ address }))]) {
    expect(() => siteTags(text), text).toThrow(/site.json.*null.*https/i)
  }
})

function png(name: string, width: number, height: number) {
  const data = file(`public/${name}`)
  expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([width, height])
  return data.length
}

test('the share card fits the preview', () => {
  expect(png('share.png', 1200, 630)).toBeLessThan(300_000)
})

test('the phone icons match the manifest', () => {
  png('apple-touch-icon.png', 180, 180)
  const manifest = JSON.parse(file('public/site.webmanifest').toString())
  expect(manifest).toMatchObject({ name: 'I Said Duck', theme_color: '#ffc93c', background_color: '#ffc93c' })
  for (const size of [192, 512]) {
    expect(manifest.icons).toContainEqual({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })
    png(`icon-${size}.png`, size, size)
  }
})
