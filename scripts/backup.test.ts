import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { routes } from '../web/e2e/robot/audit.ts'
import { hostSettings } from './backup.ts'

const headers = readFileSync('server/_headers', 'utf8')

it('every page opens, and a missing file or room never answers with the page', () => {
  const [{ source }] = hostSettings(headers).rewrites as [{ source: string }]
  const page = new RegExp(`^${source}$`)
  for (const route of [...routes, '/a/b']) expect([route, page.test(route)]).toEqual([route, true])
  for (const path of ['/api/rooms', '/api/health', '/api/sessions/x/lock', '/assets/gone.js']) expect([path, page.test(path)]).toEqual([path, false])
})
it('sends the same headers as the main site', () => {
  const [{ headers: sent }] = hostSettings(headers).headers as [{ headers: { key: string, value: string }[] }]
  expect(sent.map(({ key, value }) => `  ${key}: ${value}`)).toEqual(headers.trimEnd().split('\n').slice(1))
  expect(sent).toContainEqual({ key: 'X-Robots-Tag', value: 'noindex, nofollow' })
})
it('stops when the headers file has another shape', () => {
  expect(() => hostSettings('/assets/*\n  A: b\n')).toThrow('server/_headers')
  expect(() => hostSettings('/*\n  no value here\n')).toThrow('server/_headers')
})
