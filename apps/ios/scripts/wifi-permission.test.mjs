import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import test from 'node:test'

const derivedData = process.env.DUCK_IOS_DERIVED_DATA ?? '/private/tmp/duck-wifi-dd'
const plist = configuration => join(derivedData, 'Build/Products', configuration + '-iphonesimulator', 'ISaidDuck.app/Info.plist')

test('only the Debug app asks for local network access', t => {
  const paths = { Debug: plist('Debug'), Release: plist('Release') }
  if (!process.env.DUCK_IOS_DERIVED_DATA && !Object.values(paths).every(existsSync)) {
    t.skip('Build both iOS configurations first.')
    return
  }

  const read = path => JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', path], { encoding: 'utf8' }))
  const debug = read(paths.Debug)
  const release = read(paths.Release)

  assert.equal(debug.NSLocalNetworkUsageDescription, "Join the coach's room on this Wi-Fi network.")
  assert.equal(debug.NSAppTransportSecurity?.NSAllowsLocalNetworking, true)
  assert.equal(Object.hasOwn(release, 'NSLocalNetworkUsageDescription'), false)
  assert.equal(Object.hasOwn(release, 'NSAppTransportSecurity'), false)
})