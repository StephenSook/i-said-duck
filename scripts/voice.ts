import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'

export class Refusal extends Error {}
const tags = 'Remove all tags before sharing. Export again with metadata turned off.'
// An M4A file has many places for a name or the hour of the recording. An MP3 without tags has none.
const invalid = 'Use a complete MP3 file.'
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

export function soundFile(path: string) {
  const ext = extname(path).toLowerCase()
  try {
    const info = statSync(path)
    if (!info.isFile()) throw new Refusal(invalid)
    if (info.size > 400_000) throw new Refusal(large)
    const bytes = readFileSync(path)
    if (bytes.length > 400_000) throw new Refusal(large)
    if (ext !== '.mp3') throw new Refusal('Use an MP3 file. Export the sound as MP3 with metadata turned off.')
    const seconds = mp3(bytes)
    if (seconds > 20) throw new Refusal('Trim the sound to 20 seconds or less.')
    return { bytes, file: createHash('sha256').update(bytes).digest('hex') + ext }
  } catch (error) {
    if (error instanceof Refusal) throw error
    throw new Refusal(invalid)
  }
}
