// The exact bytes of the coach's seal. The room hashes them with SHA-256, and anyone can check them after the reveal.
// Rust `seal_bytes` must give the same bytes. contracts/fixtures/seal.json holds one worked example.
import type { Goal } from './types.ts'

/** Each part is UTF-8 with its length in front, as four bytes, biggest first. So no two different lists give the same bytes. */
export function joinParts(parts: string[]): Uint8Array {
  const encoded = parts.map((part) => new TextEncoder().encode(part))
  const out = new Uint8Array(encoded.reduce((sum, part) => sum + 4 + part.length, 0))
  let at = 0
  for (const part of encoded) {
    new DataView(out.buffer).setUint32(at, part.length)
    out.set(part, at + 4)
    at += 4 + part.length
  }
  return out
}

/** Goals go in the order the coach marked them, each as who|how|grade, joined by commas. */
export const sealBytes = (room: string, round: string, wording: string, goals: Goal[], salt: string): Uint8Array =>
  joinParts([room, round, wording, goals.map((g) => `${g.who}|${g.how}|${g.grade}`).join(','), salt])
