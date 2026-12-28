import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateRawSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { hide, scanPacked } from './leak_scan.ts'

// Every plant is made up, and put together here so this file never holds one whole.
const NAMES = ['Quillfeather', 'Zorkex', 'Zork Example']
const KEY = ['AKIA', 'MADEUPEXAMPLE000'].join('')

type Member = { name: string; data?: string | Buffer; stored?: boolean; flags?: number; size?: number; crc?: number; packed?: Buffer }

function zip(members: Member[]): Buffer {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let at = 0
  for (const m of members) {
    const name = Buffer.from(m.name)
    const data = Buffer.from(m.data ?? '')
    const packed = m.packed ?? (m.stored ? data : deflateRawSync(data))
    const shared = Buffer.alloc(26)
    shared.writeUInt16LE(20, 0)
    shared.writeUInt16LE(m.flags ?? 0, 2)
    shared.writeUInt16LE(m.stored ? 0 : 8, 4)
    shared.writeUInt32LE(m.crc ?? crc32(data), 10)
    shared.writeUInt32LE(packed.length, 14)
    shared.writeUInt32LE(m.size ?? data.length, 18)
    shared.writeUInt16LE(name.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), shared, name, packed])
    const entry = Buffer.alloc(46)
    entry.write('PK\x01\x02')
    entry.writeUInt16LE(20, 4)
    shared.copy(entry, 6)
    entry.writeUInt32LE(at, 42)
    locals.push(local)
    central.push(entry, name)
    at += local.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06')
  end.writeUInt16LE(members.length, 8)
  end.writeUInt16LE(members.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...locals, directory, end])
}

const dex = (...parts: Buffer[]) => Buffer.concat([Buffer.from('dex\n035\0'), Buffer.from([0, 1, 0, 2]), ...parts, Buffer.from([0, 0])])
/** A compiled plist that is one list of short strings. Each string has a letter as its marker byte, hard against its text. */
function plist(strings: string[]): Buffer {
  const objects = [Buffer.from([0xa0 + strings.length, ...strings.map((_, i) => i + 1)]), ...strings.map((s) => Buffer.from(`${String.fromCharCode(0x50 + s.length)}${s}`))]
  let at = 8
  const offsets = objects.map((o) => { const here = at; at += o.length; return here })
  const trailer = Buffer.alloc(32)
  trailer[6] = 1
  trailer[7] = 1
  trailer.writeBigUInt64BE(BigInt(objects.length), 8)
  trailer.writeBigUInt64BE(BigInt(at), 24)
  return Buffer.concat([Buffer.from('bplist00'), ...objects, Buffer.from(offsets), trailer])
}

const scan = (members: Member[] | Buffer, names = NAMES, rounds: string[] = []) => scanPacked('app.apk', Array.isArray(members) ? zip(members) : members, names, rounds)
const found = (members: Member[] | Buffer) => scan(members).faults.map((f) => `${f.file}:${f.line} ${f.rule}`)

describe('the leak scan opens packed files', () => {
  it('a clean file passes, and every member is counted', () => {
    const inner = zip([{ name: 'deep.txt', data: 'quiet words' }])
    const clean = scan([
      { name: 'assets/' , stored: true },
      { name: 'assets/a.txt', data: 'somebody went left', stored: true },
      { name: 'assets/b.json', data: '{"madeUp": true}' },
      { name: 'classes.dex', data: dex(Buffer.from('ordinary words'), Buffer.from([0]), Buffer.from('more ordinary words', 'utf16le')) },
      { name: 'Info.plist', data: plist(['ordinary', 'words']) },
      { name: 'assets/inner.zip', data: inner, stored: true },
    ])
    // The folder is not a member to read, and the inner zip counts as the one member inside it.
    expect(clean).toEqual({ faults: [], read: 5 })
  })

  it('a name in a text member, stored or deflated', () => {
    for (const stored of [true, false])
      expect(found([{ name: 'assets/a.txt', data: 'one\nthen QUILLFEATHER went left', stored }])).toEqual(['app.apk!assets/a.txt:2 real name'])
  })

  it('a name in the name of a member', () => {
    expect(found([{ name: 'res/quillfeather_notes.txt', data: 'words' }])).toEqual(['app.apk!res/quillfeather_notes.txt:0 real name in the member name'])
    expect(found([{ name: 'zork_example/' , stored: true }, { name: 'a.txt', data: 'words' }])).toEqual(['app.apk!zork_example/:0 real name in the member name'])
  })

  it('a printed place never shows the name or the key it found', () => {
    expect(hide('app.apk!zork_example/a.txt', NAMES)).toBe('app.apk!***/a.txt')
    expect(hide(`app.apk!${KEY}.txt`)).toBe('app.apk!***.txt')
  })

  it('a name as UTF-16LE inside a .dex, at an even and an odd place', () => {
    for (const before of [[], [7]])
      expect(found([{ name: 'classes.dex', data: dex(Buffer.from(before), Buffer.from([0, 0]), Buffer.from('Quillfeather', 'utf16le')) }])).toEqual(['app.apk!classes.dex:0 real name'])
  })

  it('a length byte that looks like a letter or digit does not hide a name', () => {
    const text = 'Quillfeather went to the far side and waited there'
    const byte = Buffer.from([text.length])
    expect(byte.toString()).toMatch(/\d/)
    for (const data of [
      dex(byte, Buffer.from(text)),
      dex(byte, byte, Buffer.from(text)),
      dex(Buffer.from([0, 0, text.length, 0]), Buffer.from(text, 'utf16le')),
    ]) expect(found([{ name: 'resources.arsc', data }])).toEqual(['app.apk!resources.arsc:0 real name'])
  })

  it('a very long string in a binary member is read, not given up on', () => {
    expect(found([{ name: 'lib/a.so', data: dex(Buffer.alloc(10_000_000, 'a'), Buffer.from(' Quillfeather')) }])).toEqual(['app.apk!lib/a.so:0 real name'])
  })

  it('a name in a compiled plist, between two marker letters', () => {
    expect(found([{ name: 'Info.plist', data: plist(['Zorkex', 'ordinary']) }])).toEqual(['app.apk!Info.plist:0 real name'])
  })

  it('a key in a nested zip, and in a binary member', () => {
    const inner = zip([{ name: 'config.txt', data: `key=${KEY}` }])
    expect(found([{ name: 'assets/inner.zip', data: inner }])).toEqual(['app.apk!assets/inner.zip!config.txt:1 secret key'])
    expect(found([{ name: 'lib/a.so', data: dex(Buffer.from(KEY)) }])).toEqual(['app.apk!lib/a.so:0 secret key'])
  })

  it('a live room round in a member', () => {
    expect(scan([{ name: 'a.txt', data: 'pond-room-9' }], [], ['pond-room-9']).faults).toEqual([{ file: 'app.apk!a.txt', line: 0, rule: 'a live room round in a public file' }])
  })

  it('an encrypted member', () => {
    expect(found([{ name: 'a.txt', data: 'words', flags: 1 }, { name: 'b.txt', data: 'words' }])).toEqual(['app.apk!a.txt:0 encrypted member'])
  })

  it('a size that does not match, smaller or larger, stored or deflated', () => {
    for (const stored of [true, false])
      for (const size of [3, 9])
        expect(found([{ name: 'a.txt', data: 'words', stored, size }, { name: 'b.txt', data: 'words' }]), `${stored} ${size}`).toEqual(['app.apk!a.txt:0 size that does not match'])
  })

  it('a member that cannot be read', () => {
    const good = { name: 'b.txt', data: 'words' }
    expect(found([{ name: 'a.txt', data: 'words', packed: Buffer.from([0xff, 0xff, 0xff]) }, good])).toEqual(['app.apk!a.txt:0 member that cannot be read'])
    expect(found([{ name: 'a.txt', data: 'words', crc: 1 }, good])).toEqual(['app.apk!a.txt:0 member that cannot be read'])
  })

  it('a packed file that is broken, or lists fewer members than it holds', () => {
    const whole = zip([{ name: 'a.txt', data: 'words' }, { name: 'b.txt', data: 'words' }])
    const fewer = Buffer.from(whole)
    fewer.writeUInt16LE(1, fewer.length - 14)
    fewer.writeUInt16LE(1, fewer.length - 12)
    for (const bytes of [Buffer.from('not a zip'), whole.subarray(0, whole.length - 4), fewer])
      expect(scan(bytes).faults.map((f) => f.rule)).toContain('packed file that cannot be read')
  })

  it('a member over 200 MB', () => {
    expect(found([{ name: 'a.bin', data: 'words', size: 200 * 1024 * 1024 + 1 }, { name: 'b.txt', data: 'words' }])).toEqual(['app.apk!a.bin:0 member over 200 MB'])
  })

  it('a zip inside a zip two deep is read, and three deep fails', () => {
    const wrap = (times: number) => Array.from({ length: times }).reduce<Buffer>((data) => zip([{ name: 'in.zip', data }]), zip([{ name: 'a.txt', data: 'words' }]))
    expect(scan(wrap(2))).toEqual({ faults: [], read: 1 })
    expect(found(wrap(3))).toContain('app.apk!in.zip!in.zip!in.zip:0 zip inside a zip more than two deep')
  })

  it('a packed kind inside that is not a zip cannot be opened', () => {
    expect(found([{ name: 'a.sqlite', data: 'words' }, { name: 'b.txt', data: 'words' }])).toEqual(['app.apk!a.sqlite:0 packed file this scan cannot open'])
  })

  it('the numbers of known libraries pass in program files, and no other number or place does', () => {
    const known = String(2_097_150)
    const other = String(2_097_151)
    expect(found([{ name: 'classes.dex', data: dex(Buffer.from(`at most ${known} threads`)) }])).toEqual([])
    expect(found([{ name: 'classes.dex', data: dex(Buffer.from(`at most ${other} threads`)) }])).toEqual(['app.apk!classes.dex:0 seven-digit id'])
    expect(found([{ name: 'assets/a.json', data: `{"n": ${known}}` }])).toEqual(['app.apk!assets/a.json:1 seven-digit id'])
  })

  it('a font read by hand passes, and the same font with more bytes, or another font, is read like any file', () => {
    const font = readFileSync('apps/android/app/src/main/res/font/nunito.ttf')
    expect(found([{ name: 'res/a.ttf', data: font }])).toEqual([])
    expect(found([{ name: 'res/a.ttf', data: readFileSync('apps/ios/App/Fonts/Nunito-Black.ttf') }])).not.toEqual([])
    expect(found([{ name: 'res/a.ttf', data: Buffer.concat([font, Buffer.from('\0by Quillfeather')]) }])).toContain('app.apk!res/a.ttf:0 real name')
  })

  it('no other .gz passes', () => {
    expect(found([{ name: 'list.gz', data: gzipSync('words') }, { name: 'b.txt', data: 'words' }])).toEqual(['app.apk!list.gz:0 packed file this scan cannot open'])
  })

  it('a zip without any data has zero members read', () => {
    for (const members of [[], [{ name: 'assets/', stored: true }], [{ name: 'empty.txt' }]])
      expect(scan(members)).toEqual({ faults: [{ file: 'app.apk', line: 0, rule: 'packed file with zero members read' }], read: 0 })
  })

  it('the command counts the members, turns red on a plant and never prints the name', () => {
    const dir = mkdtempSync(join(tmpdir(), 'duck-packed-'))
    const run = () => spawnSync(process.execPath, ['scripts/leak_scan.ts', join(dir, 'site'), '--names', join(dir, 'names.txt')], { encoding: 'utf8' })
    try {
      writeFileSync(join(dir, 'names.txt'), NAMES.join('\n'))
      mkdirSync(join(dir, 'site'))
      for (const kind of ['apk', 'ipa', 'aab', 'zip']) writeFileSync(join(dir, 'site', `app.${kind}`), zip([{ name: 'a.txt', data: 'words' }, { name: 'b.txt', data: 'words', stored: true }]))
      const green = run()
      expect(green.stdout).toContain('4 files read, 8 members of packed files read')
      expect(green.status).toBe(0)
      for (const kind of ['apk', 'aab']) {
        const path = join(dir, 'site', 'app.' + kind)
        const original = readFileSync(path)
        writeFileSync(path, zip([{ name: 'assets/a.json', data: JSON.stringify({ madeUp: true, value: 2_700_001 }) }]))
        const planted = run()
        expect(planted.status).toBe(1)
        expect(planted.stdout).toContain('app.' + kind + '!assets/a.json:1 seven-digit id')
        expect(planted.stdout).not.toContain(String(2_700_001))
        writeFileSync(path, original)
      }
      writeFileSync(join(dir, 'site', 'app.ipa'), zip([{ name: 'Payload/zork_example.txt', data: 'then Quillfeather went left' }]))
      const red = run()
      expect(red.status).toBe(1)
      expect(red.stdout).toContain('app.ipa!Payload/***.txt:1 real name')
      expect(red.stdout).toContain('app.ipa!Payload/***.txt:0 real name in the member name')
      expect(red.stdout.toLowerCase()).not.toMatch(/quillfeather|zork/)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
