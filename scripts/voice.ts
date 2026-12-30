import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'

export class Refusal extends Error {}
const tags = 'Remove all tags before sharing. Export again with metadata turned off.'
const invalid = 'Use a complete MP3 or M4A audio file with the matching file ending.'
const large = 'Use a sound file of 400 KB or less.'

// Count every Layer III frame. A variable bit rate makes file size a poor clock.
function mp3(bytes: Buffer) {
  const high = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
  const low = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
  let frames = 0
  let rate = 0
  let samples = 0
  // A clean export can still include the encoder version and zero padding.
  if (bytes.toString('latin1', 0, 3) === 'ID3') {
    const size = bytes.subarray(6, 10).reduce((n, b) => n * 128 + b, 0)
    const info = bytes.subarray(10, 10 + size)
    const encoder = info.toString('latin1', 0, 4) === 'TSSE' && [0, 3].includes(info[10]!) &&
      /^Lavf[\d.]+\0*$/.test(info.toString('latin1', 11))
    if (size > 256 || (!encoder && info.some(b => b !== 0))) throw new Refusal(tags)
    bytes = bytes.subarray(10 + size)
  }
  for (let i = 0; i < bytes.length;) {
    if (['ID3', 'TAG', 'APE', 'LYR'].includes(bytes.toString('latin1', i, i + 3))) throw new Refusal(tags)
    const h = bytes.readUInt32BE(i)
    const version = (h >> 19) & 3
    const speed = (version === 3 ? high : low)[(h >> 12) & 15]
    const base = [44100, 48000, 32000][(h >> 10) & 3]
    if (h >>> 21 !== 2047 || ((h >> 17) & 3) !== 1 || version === 1 || !speed || !base) throw new Refusal(invalid)
    const hz = base / (version === 3 ? 1 : version === 2 ? 2 : 4)
    if (rate && rate !== hz) throw new Refusal(invalid)
    rate = hz
    const count = version === 3 ? 1152 : 576
    samples += count
    frames++
    i += Math.floor(count * 125 * speed / hz) + ((h >> 9) & 1)
    if (i > bytes.length) throw new Refusal(invalid)
  }
  if (frames < 2) throw new Refusal(invalid)
  return samples / rate
}

// Read box boundaries instead of searching compressed sound for four-letter names.
function partsOf(data: Buffer) {
  const parts = new Map<string, Buffer>()
  for (let i = 0; i < data.length;) {
    const size = data.readUInt32BE(i)
    const key = data.toString('latin1', i + 4, i + 8)
    if (size < 8 || i + size > data.length) throw new Refusal(invalid)
    if (parts.has(key) && key !== 'free') throw new Refusal(invalid)
    parts.set(key, data.subarray(i + 8, i + size))
    i += size
  }
  return parts
}

// An empty iTunes tag list or the encoder version alone cannot name a person.
function checkTags(data: Buffer) {
  const user = partsOf(data)
  if (user.size !== 1 || !user.has('meta')) throw new Refusal(tags)
  const meta = partsOf(user.get('meta')!.subarray(4))
  if (meta.size !== 2 || !meta.has('ilst') || !meta.has('hdlr') ||
    !/^\0*$/.test(meta.get('hdlr')!.toString('latin1', 24))) throw new Refusal(tags)
  const items = partsOf(meta.get('ilst')!)
  if (!items.size) return
  if (items.size !== 1 || !items.has('\xa9too')) throw new Refusal(tags)
  const encoder = partsOf(items.get('\xa9too')!)
  if (encoder.size !== 1 || !/^Lavf[\d.]+$/.test(encoder.get('data')?.toString('latin1', 8) ?? '')) throw new Refusal(tags)
}

function boxes(data: Buffer) {
  const parts = partsOf(data)
  for (const [key, value] of parts) {
    if (key === 'udta') checkTags(value)
    if (['meta', 'ilst', 'uuid', 'ID32', 'name'].includes(key) || key.startsWith('\xa9')) throw new Refusal(tags)
  }
  return (key: string) => {
    const part = parts.get(key)
    if (!part?.length) throw new Refusal(invalid)
    return part
  }
}

function duration(header: Buffer) {
  const wide = header[0] === 1
  const scale = header.readUInt32BE(wide ? 20 : 12)
  const ticks = wide ? Number(header.readBigUInt64BE(24)) : header.readUInt32BE(16)
  if (!scale || !ticks) throw new Refusal(invalid)
  return ticks / scale
}

function m4a(bytes: Buffer) {
  const file = boxes(bytes)
  const movie = boxes(file('moov'))
  const media = boxes(boxes(movie('trak'))('mdia'))
  const handler = media('hdlr')
  const table = boxes(boxes(media('minf'))('stbl'))
  const sample = boxes(table('stsd').subarray(8))('mp4a')
  if (!['M4A ', 'isom', 'mp41', 'mp42'].includes(file('ftyp').toString('latin1', 0, 4)) ||
    handler.toString('latin1', 8, 12) !== 'soun' || sample.length < 28 ||
    boxes(sample.subarray(28))('esds')[4] !== 3) throw new Refusal(invalid)
  if (!/^(SoundHandler|Core Media Audio|Sound Media Handler)?\0*$/.test(handler.toString('latin1', 24))) throw new Refusal(tags)
  const sizes = table('stsz')
  const count = sizes.readUInt32BE(8)
  const fixed = sizes.readUInt32BE(4)
  let total = fixed * count
  if (!fixed) for (let i = 0; i < count; i++) total += sizes.readUInt32BE(12 + 4 * i)
  if (!count || total !== file('mdat').length) throw new Refusal(invalid)
  const times = table('stts')
  let frames = 0
  let ticks = 0
  for (let i = 0; i < times.readUInt32BE(4); i++) {
    const n = times.readUInt32BE(8 + 8 * i)
    frames += n
    ticks += n * times.readUInt32BE(12 + 8 * i)
  }
  const header = media('mdhd')
  if (frames !== count || !ticks) throw new Refusal(invalid)
  return Math.max(duration(movie('mvhd')), duration(header), ticks / header.readUInt32BE(header[0] === 1 ? 20 : 12))
}

export function soundFile(path: string) {
  const ext = extname(path).toLowerCase()
  try {
    const info = statSync(path)
    if (!info.isFile()) throw new Refusal(invalid)
    if (info.size > 400_000) throw new Refusal(large)
    const bytes = readFileSync(path)
    if (bytes.length > 400_000) throw new Refusal(large)
    if (ext !== '.mp3' && ext !== '.m4a') throw new Refusal(invalid)
    const seconds = ext === '.mp3' ? mp3(bytes) : m4a(bytes)
    if (seconds > 20) throw new Refusal('Trim the sound to 20 seconds or less.')
    return { bytes, file: createHash('sha256').update(bytes).digest('hex') + ext }
  } catch (error) {
    if (error instanceof Refusal) throw error
    throw new Refusal(invalid)
  }
}
