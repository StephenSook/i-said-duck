import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'

const scanner = join(process.cwd(), 'scripts/check_private_push.ts')
const zero = '0'.repeat(40)

// On Pravin's Windows laptop a test of 10 seconds passed 30 while the whole check ran beside it. So Windows gets 60, and every other computer keeps its limits.
const windows = process.platform === 'win32'
const LIMIT = windows ? 60_000 : 30_000

function makeRepo(names?: string[], allowed?: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'private-push-'))
  const repo = join(root, 'repo')
  const globalConfig = join(root, 'global-config')
  mkdirSync(repo)
  writeFileSync(globalConfig, '')
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
    GIT_CONFIG_GLOBAL: globalConfig,
    GIT_CONFIG_NOSYSTEM: '1',
  }
  const git = (args: string[]) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8' }).trim()
  git(['init', '-q', '-b', 'main'])
  git(['config', 'user.name', 'Made Up User'])
  git(['config', 'user.email', 'made-up@example.invalid'])
  if (names) {
    const file = join(root, 'private-names.txt')
    writeFileSync(file, names.join('\n'))
    git(['config', 'duck.privateNames', file])
  }
  if (allowed) {
    const file = join(root, 'allowed-words.txt')
    writeFileSync(file, allowed.join('\n'))
    git(['config', 'duck.allowedWords', file])
  }
  const commit = (file: string, text: string, message = 'made up change') => {
    mkdirSync(dirname(join(repo, file)), { recursive: true })
    writeFileSync(join(repo, file), text)
    git(['add', '--', file])
    git(['commit', '-qm', message])
    return git(['rev-parse', 'HEAD'])
  }
  const run = (head = git(['rev-parse', 'HEAD']), ref = 'refs/heads/main', server = 'origin') => spawnSync(
    process.execPath,
    ['--import', import.meta.resolve('tsx'), scanner, server],
    {
      cwd: repo,
      env,
      encoding: 'utf8',
      input: `${ref} ${head} ${ref} ${zero}\n`,
    },
  )
  return { root, repo, env, git, commit, run }
}

test('the private push check reads only its repo settings and checks every pushed commit', () => {
  const clean = makeRepo(['Quillfeather', 'Zorkex'])
  try {
    clean.commit('notes.txt', 'zorkexy is not a whole word\nordinary text')
    const result = clean.run()
    expect(result.status, result.stdout + result.stderr).toBe(0)
  } finally {
    rmSync(clean.root, { recursive: true })
  }

  const inFile = makeRepo(['Quillfeather'])
  try {
    const head = inFile.commit('notes.txt', 'ordinary text\nQUILLFEATHER was here')
    const result = inFile.run(head)
    expect(result.status).toBe(1)
    expect(result.stdout).toContain(`${head} notes.txt:2`)
    expect(result.stdout).not.toContain('Quillfeather')
  } finally {
    rmSync(inFile.root, { recursive: true })
  }

  const inMessage = makeRepo(['Zorkex'])
  try {
    const head = inMessage.commit('notes.txt', 'ordinary text', 'Zorkex moved the made-up note')
    const result = inMessage.run(head)
    expect(result.status).toBe(1)
    expect(result.stdout).toContain(`${head} commit message:1`)
    expect(result.stdout).not.toContain('Zorkex')
  } finally {
    rmSync(inMessage.root, { recursive: true })
  }

  const removedLater = makeRepo(['Quillfeather'])
  try {
    const added = removedLater.commit('notes.txt', 'Quillfeather was added')
    const head = removedLater.commit('notes.txt', 'ordinary text', 'removed the old made-up line')
    const result = removedLater.run(head)
    expect(result.status).toBe(1)
    expect(result.stdout).toContain(`${added} notes.txt:1`)
    expect(result.stdout).not.toContain('Quillfeather')
  } finally {
    rmSync(removedLater.root, { recursive: true })
  }

  const noSetting = makeRepo()
  try {
    noSetting.commit('notes.txt', 'ordinary text')
    const result = noSetting.run()
    expect(result.status).toBe(0)
    expect(result.stdout.trim().split('\n')).toEqual(['private check did not run'])
  } finally {
    rmSync(noSetting.root, { recursive: true })
  }

  for (const names of [undefined, []]) {
    const invalid = makeRepo(names)
    try {
      invalid.commit('notes.txt', 'ordinary text')
      if (!names) {
        const missing = join(invalid.root, 'missing-names.txt')
        invalid.git(['config', 'duck.privateNames', missing])
      }
      const result = invalid.run()
      expect(result.status).toBe(1)
      expect(result.stdout).toContain('names file')
    } finally {
      rmSync(invalid.root, { recursive: true })
    }
  }

  const allowedWord = makeRepo(['Hope'])
  try {
    const file = join(allowedWord.repo, 'allowed-words.txt')
    writeFileSync(file, 'hope')
    allowedWord.git(['config', 'duck.allowedWords', file])
    allowedWord.commit('notes.txt', 'Hope gave the duck a made-up name')
    expect(allowedWord.run().status).toBe(0)
  } finally {
    rmSync(allowedWord.root, { recursive: true })
  }

  const personalPath = makeRepo(['Quillfeather'])
  try {
    const head = personalPath.commit('notes.txt', 'Saved in ' + ['', 'Users', 'madeup-home', 'Documents', 'note.txt'].join('/'))
    const result = personalPath.run(head)
    expect(result.status).toBe(1)
    expect(result.stdout).toContain(`${head} notes.txt:1`)
    expect(result.stdout).not.toContain('madeup-home')
  } finally {
    rmSync(personalPath.root, { recursive: true })
  }
}, LIMIT)

test('a name added while resolving a merge blocks the push', () => {
  const repo = makeRepo(['Quillfeather'])
  try {
    repo.commit('notes.txt', 'base line')
    repo.git(['checkout', '-q', '-b', 'side'])
    repo.commit('notes.txt', 'side line')
    repo.git(['checkout', '-q', 'main'])
    repo.commit('notes.txt', 'main line')
    const merge = spawnSync('git', ['merge', '--no-ff', 'side', '-m', 'made up merge'], { cwd: repo.repo, env: repo.env, stdio: 'ignore' })
    expect(merge.status).toBe(1)
    writeFileSync(join(repo.repo, 'notes.txt'), 'Quillfeather resolved the conflict')
    repo.git(['add', 'notes.txt'])
    repo.git(['commit', '-qm', 'made up resolution'])
    const head = repo.git(['rev-parse', 'HEAD'])
    const result = repo.run(head)
    expect(result.status).toBe(1)
    expect(result.stdout).toContain(`${head} notes.txt:1`)
    expect(result.stdout).not.toContain('Quillfeather')
  } finally {
    rmSync(repo.root, { recursive: true })
  }
}, LIMIT)

test('a private name in an added file name stops the push without showing the name', () => {
  const repo = makeRepo(['Quillfeather'])
  try {
    const head = repo.commit('Quillfeather.txt', 'ordinary text')
    const result = repo.run(head)
    expect(result.status).toBe(1)
    expect(result.stdout).toContain(`${head} ***:1`)
    expect(result.stdout).not.toContain('Quillfeather')
  } finally {
    rmSync(repo.root, { recursive: true })
  }
}, windows ? 60_000 : undefined)

// Measured on Pravin's Windows laptop: up to 5.7 seconds while the whole check runs beside it. Every other computer keeps 5.
test(`a thousand invented names and fifty commits take under ${windows ? 15 : 5} seconds`, () => {
  const repo = makeRepo(Array.from({ length: 1_000 }, (_, i) => `InventedName${i.toString().padStart(4, '0')}`))
  try {
    for (let i = 0; i < 50; i++) repo.commit('notes.txt', `ordinary text ${i}`, `made up commit ${i}`)
    const start = performance.now()
    const result = repo.run()
    const took = performance.now() - start
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(took).toBeLessThan(windows ? 15_000 : 5_000)
  } finally {
    rmSync(repo.root, { recursive: true })
  }
}, LIMIT)

test('a new branch is checked only for what the server does not have yet', () => {
  const repo = makeRepo(['Quillfeather'])
  try {
    const old = repo.commit('old.txt', 'Quillfeather was public long ago')
    repo.git(['update-ref', 'refs/remotes/origin/main', old])
    repo.commit('notes.txt', 'ordinary text')
    const result = repo.run()
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain('1 commits checked')
    // The same commits are new to every other server, also to one with only an address.
    expect(repo.run(undefined, undefined, 'elsewhere').status).toBe(1)
    expect(repo.run(undefined, undefined, 'https://example.invalid/duck.git').status).toBe(1)
    repo.git(['update-ref', '-d', 'refs/remotes/origin/main'])
    repo.git(['update-ref', 'refs/remotes/private/main', old])
    expect(repo.run().status).toBe(1)
    repo.git(['update-ref', 'refs/remotes/origin/main', old])
    const head = repo.commit('new.txt', 'Quillfeather again')
    expect(repo.run().stdout).toContain(`${head} new.txt:1`)
  } finally {
    rmSync(repo.root, { recursive: true })
  }
}, LIMIT)

test('a home folder without a person in it is normal text', () => {
  const repo = makeRepo(['Quillfeather'])
  try {
    repo.commit('notes.txt', 'Open ~/Library/Android/sdk first')
    expect(repo.run().status).toBe(0)
  } finally {
    rmSync(repo.root, { recursive: true })
  }
}, LIMIT)

test('an empty file, a hidden diff, a branch name and a tag cannot carry a name out', () => {
  const stopped = (carry: (repo: ReturnType<typeof makeRepo>) => ReturnType<ReturnType<typeof makeRepo>['run']>) => {
    const repo = makeRepo(['Quillfeather', 'Zor-kex'])
    try {
      repo.commit('notes.txt', 'ordinary text')
      const result = carry(repo)
      expect(result.status, result.stdout + result.stderr).toBe(1)
      expect(result.stdout + result.stderr).not.toMatch(/quillfeather|zor-kex/i)
      return result.stdout
    } finally {
      rmSync(repo.root, { recursive: true })
    }
  }
  expect(stopped(repo => { repo.commit('about-Quillfeather.txt', ''); return repo.run() })).toMatch(/ \*\*\*:1/)
  expect(stopped(repo => {
    repo.commit('.gitattributes', '*.dat -diff')
    repo.commit('list.dat', 'one\nQuillfeather')
    return repo.run()
  })).toContain('list.dat:2')
  expect(stopped(repo => repo.run(undefined, 'refs/heads/next/quillfeather-round'))).toContain('branch or tag name')
  expect(stopped(repo => repo.run(undefined, 'refs/heads/next/zor-kex_round'))).toContain('branch or tag name')
  expect(stopped(repo => { repo.commit('by-zor-kex.txt', 'ordinary text'); return repo.run() })).toContain(':1')
  expect(stopped(repo => { repo.commit('wide.txt', [...'Quillfeather'].join('\0')); return repo.run() })).toContain('wide.txt:1')
  expect(stopped(repo => { repo.commit('fields.txt', 'a\0Quillfeather\0b'); return repo.run() })).toContain('fields.txt:1')
  expect(stopped(repo => { repo.commit('notes.txt', 'Zor kex was here'); return repo.run() })).toContain('notes.txt:1')
  expect(stopped(repo => {
    repo.git(['tag', '-a', 'v1', '-m', 'Thanks to Quillfeather'])
    return repo.run(repo.git(['rev-parse', 'v1']), 'refs/tags/v1')
  })).toContain('tag message')
}, LIMIT)

test('a short name by chance in the bytes of a picture does not stop a push, a long one does', () => {
  const repo = makeRepo(['Zork', 'Quillfeather', 'Seat 1'], ['seat 1'])
  try {
    const bytes = (word: string) => '\x89PNG\0\x01 ' + word + ' \x02\ufffd'
    repo.commit('picture.png', bytes('zork'))
    repo.commit('notes.txt', 'seat 1 goes first')
    const fine = repo.run()
    expect(fine.status, fine.stdout).toBe(0)
    repo.commit('other.png', bytes('Quillfeather'))
    expect(repo.run().status).toBe(1)
    repo.git(['update-ref', 'refs/remotes/origin/main', repo.git(['rev-parse', 'HEAD'])])
    const author = repo.commit('card.pdf', '%PDF-1.7\n/Author (Zork)')
    expect(repo.run().stdout).toContain(`${author} card.pdf:2`)
    repo.git(['update-ref', 'refs/remotes/origin/main', author])
    // The same byte in a text file changes nothing there.
    const head = repo.commit('odd.txt', '\x01 Zork was here')
    expect(repo.run().stdout).toContain(`${head} odd.txt:1`)
    repo.git(['update-ref', 'refs/remotes/origin/main', head])
    const wide = repo.commit('wide.txt', [...'Zork'].join('\0'))
    expect(repo.run().stdout).toContain(`${wide} wide.txt:1`)
  } finally {
    rmSync(repo.root, { recursive: true })
  }
}, LIMIT)
