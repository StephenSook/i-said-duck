import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

test('the word guard catches each planted claim in untracked product copy', () => {
  const cwd = mkdtempSync('.words-')
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
  const run = () => spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), join(process.cwd(), 'scripts/check_words.ts')], { cwd, env, encoding: 'utf8' })
  try {
    execFileSync('git', ['init', '-q'], { cwd, env })
    mkdirSync(join(cwd, 'web/src'), { recursive: true })
    for (let i = 0; i < 10; i++) writeFileSync(join(cwd, 'web/src', i + '.tsx'), '// wrong shape\nconst heard = <p>The words left this open.</p>')
    const clean = run()
    expect(clean.status, clean.stderr).toBe(0)
    expect(clean.stdout).toContain('words ok, 10 files read')
    const claims = ['heard', 'landed', 'proved', 'scouting tool', 'wasted', 'Player 3 was wrong', 'You are wrong', 'Seat 2 got it wrong']
    writeFileSync(join(cwd, 'web/src/plant.tsx'), claims.map(c => '<p>' + c + '</p>;').join('\n'))
    writeFileSync(join(cwd, 'web/index.html'), '<p>SCOUTING\n TOOL</p>')
    const red = run()
    expect(red.status).toBe(1)
    for (const i of claims.keys()) expect.soft(red.stdout).toContain(`web/src/plant.tsx:${i + 1} claims too much`)
    expect(red.stdout).toContain('web/index.html:1 claims too much')
  } finally {
    rmSync(cwd, { recursive: true })
  }
}, process.platform === 'win32' ? 60_000 : 30_000) // it starts other programs, and that is slow on Windows
