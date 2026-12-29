import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('keeps iPhone tracking off and declares both system API reasons', () => {
  const file = new URL('../../../apps/ios/App/PrivacyInfo.xcprivacy', import.meta.url)
  const xml = readFileSync(file, 'utf8').replace(/<!--.*?-->/gs, '').replace(/>\s+</g, '><')
  expect(xml).toContain('<key>NSPrivacyTracking</key><false/>')
  const entries = xml.split('<key>NSPrivacyAccessedAPITypes</key>')[1]
  for (const [category, reason] of [['SystemBootTime', '35F9.1'], ['FileTimestamp', 'C617.1']]) {
    expect(entries).toContain('<key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategory' + category +
      '</string><key>NSPrivacyAccessedAPITypeReasons</key><array><string>' + reason + '</string></array>')
  }
})
