// A test tone, never speech. MPEG-1 Layer III, mono, 32 kHz, 32 kbit/s.
// One nonzero frequency coefficient in each half of the frame (Huffman table 1).
export function testTone(frames = 120) {
  const frame = Buffer.alloc(144)
  frame.set([0xff, 0xfb, 0x18, 0xc0])
  const granule = '000000001011' + '000001001' + '10111110' + '00000' + '00001'.repeat(3) + '0'.repeat(10)
  const bits = '0'.repeat(18) + granule.repeat(2) + '11111111010'.repeat(2) + '00'
  for (let i = 0; i < bits.length; i += 8) frame[4 + i / 8] = parseInt(bits.slice(i, i + 8), 2)
  return Buffer.concat(Array<Buffer>(frames).fill(frame))
}
