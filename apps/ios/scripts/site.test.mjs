import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { siteTags } from '../../../web/site.ts'

const id = 'com.stephensookra.isaidduck'
const apple = 'ABCDE12345'
const android = Array(32).fill('AB').join(':')
const scratch = 'apps/ios/Packages/DuckKit/.build'
mkdirSync(scratch, { recursive: true })
const output = () => mkdtempSync(join(scratch, 'association-'))
const config = (appleAppIdPrefix, androidCertificateFingerprint) =>
  JSON.stringify({ address: 'https://example.org', appleAppIdPrefix, androidCertificateFingerprint })

test('a private build and empty fields write nothing', () => {
  for (const text of ['{"address":null}', config('', '')]) {
    const dir = output()
    siteTags(text, dir)
    assert.deepEqual(readdirSync(dir), [])
  }
})

test('either platform can ship alone or together', () => {
  for (const [a, b] of [[apple, ''], ['', android], [apple, android]]) {
    const dir = output()
    siteTags(config(a, b), dir)
    const files = join(dir, '.well-known')
    const headers = readFileSync(join(dir, '_headers'), 'utf8')
    const read = name => {
      assert.ok(headers.includes('/.well-known/' + name + '\n  Content-Type: application/json'))
      return JSON.parse(readFileSync(join(files, name), 'utf8'))
    }
    assert.equal(readdirSync(files).length, Number(!!a) + Number(!!b))
    if (a) assert.deepEqual(read('apple-app-site-association'), {
      applinks: { details: [{ appIDs: [apple + '.' + id], components: [{ '/': '/play' }] }] },
    })
    if (b) assert.deepEqual(read('assetlinks.json'), [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: id, sha256_cert_fingerprints: [android] },
      relation_extensions: { 'delegate_permission/common.handle_all_urls': {
        dynamic_app_link_components: [{ '/': '/play' }, { '/': '*', exclude: true }],
      } },
    }])
  }
})

test('bad values stop the build before writing anything', () => {
  const dir = output()
  for (const bad of [config('abcd123456', android), config(apple + 'Z', ''), config(4, ''),
    config(apple, 'AB'), config('', android.replace(':', '-')), config('', [android])]) {
    assert.throws(() => siteTags(bad, dir), /site.json/)
  }
  assert.deepEqual(readdirSync(dir), [])
})
