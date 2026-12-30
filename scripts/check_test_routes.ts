import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const testFile = /(?:\.test\.(?:ts|tsx|mjs)|\.spec\.(?:ts|tsx)|(?:^|\/)test_[^/]*\.py|Tests\.swift|Test\.kt)$/

function gitFiles(root: string): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(Boolean).map(path => path.replaceAll('\\', '/')).filter(path => existsSync(join(root, path)))
}

function read(root: string, path: string): string {
  try { return readFileSync(join(root, path), 'utf8') } catch { return '' }
}

function strings(source: string, key: string): string[] | undefined {
  const found = [...source.matchAll(new RegExp(`\\b${key}\\s*:\\s*(\\[[\\s\\S]*?\\]|(['"])(.*?)\\2)`, 'g'))]
  if (!found.length) return undefined
  return found.flatMap(match => {
    const value = match[1]!
    return value.startsWith('[') ? [...value.matchAll(/(['"])(.*?)\1/g)].map(item => item[2]!) : [value.slice(1, -1)]
  })
}

function globRegex(glob: string): RegExp {
  let pattern = '^'
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i]!
    if (char === '*' && glob[i + 1] === '*') {
      i++
      if (glob[i + 1] === '/') { pattern += '(?:.*/)?'; i++ } else pattern += '.*'
    } else if (char === '*') pattern += '[^/]*'
    else if (char === '?') pattern += '[^/]'
    else if (char === '{') {
      const end = glob.indexOf('}', i)
      if (end < 0) pattern += '\\{'
      else {
        pattern += `(?:${glob.slice(i + 1, end).split(',').map(part => globRegex(part).source.slice(1, -1)).join('|')})`
        i = end
      }
    } else pattern += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
  }
  return new RegExp(pattern + '$')
}

function matchesAny(path: string, patterns: string[]): boolean {
  return patterns.some(pattern => globRegex(pattern).test(path))
}

function vitestRunners(root: string): (file: string) => string[] {
  const rootConfig = read(root, 'vitest.config.ts')
  const serverConfig = read(root, 'server/vitest.config.ts')
  const rootPackage = JSON.parse(read(root, 'package.json') || '{}') as { scripts?: Record<string, string> }
  const serverPackage = JSON.parse(read(root, 'server/package.json') || '{}') as { scripts?: Record<string, string> }
  const rootPatterns = rootPackage.scripts?.test?.includes('vitest run') ? strings(rootConfig, 'include') ?? [] : []
  const serverPatterns = serverPackage.scripts?.test?.includes('vitest run') ? strings(serverConfig, 'include') ?? [] : []
  return file => [
    ...(matchesAny(file, rootPatterns) ? ['Vitest (root)'] : []),
    ...(matchesAny(file, serverPatterns.map(pattern => `server/${pattern}`)) ? ['Vitest (server)'] : []),
  ]
}

type PlaywrightConfig = { testDir: string; testMatch: string[]; testIgnore: string[] }

function playwrightConfig(root: string, configPath: string, seen = new Set<string>()): PlaywrightConfig {
  if (seen.has(configPath)) return { testDir: '.', testMatch: [], testIgnore: [] }
  seen.add(configPath)
  const source = read(root, configPath)
  const inherited = [...source.matchAll(/import\s+\w+\s+from\s+['"]([^'"]+)['"]/g)]
    .map(match => match[1]!).find(path => path.startsWith('./') || path.startsWith('../'))
  const base = inherited
    ? playwrightConfig(root, join(dirname(configPath), inherited).replaceAll('\\', '/'), seen)
    : { testDir: '.', testMatch: [], testIgnore: [] }
  return {
    testDir: strings(source, 'testDir')?.[0] ?? base.testDir,
    testMatch: strings(source, 'testMatch') ?? base.testMatch,
    testIgnore: strings(source, 'testIgnore') ?? base.testIgnore,
  }
}

function liveTests(root: string): Map<string, string[]> {
  const manifest = JSON.parse(read(root, 'package.json') || '{}') as { scripts?: Record<string, string> }
  const live = new Map<string, string[]>()
  for (const command of Object.values(manifest.scripts ?? {})) {
    if (!command.includes('LIVE=1')) continue
    for (const part of command.split(/\s*&&\s*/)) {
      if (!part.includes('LIVE=1') || !part.includes('playwright test')) continue
      const config = part.match(/(?:-c|--config)\s+([^\s]+)/)?.[1]
      const configPath = (config ?? 'playwright.config.ts').replaceAll('\\', '/')
      const args = part.slice(part.indexOf('playwright test') + 'playwright test'.length)
      const tokens = [...args.matchAll(/"([^"]+)"|'([^']+)'|([^\s]+)/g)].map(match => match[1] ?? match[2] ?? match[3]!)
      const tests: string[] = []
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i]!
        if (token === '-c' || token === '--config') { i++; continue }
        if (token.startsWith('-')) continue
        if (/\.(?:spec|test)\.[jt]sx?$/.test(token)) tests.push(token.replaceAll('\\', '/'))
      }
      live.set(configPath, [...(live.get(configPath) ?? []), ...tests])
    }
  }
  return live
}

function playwrightRunners(root: string, knownFiles: string[]): (file: string) => string[] {
  const configs = knownFiles.filter(path => /(?:^|\/)playwright(?:\.[^/]+)?\.config\.[cm]?[jt]sx?$/.test(path))
  const live = liveTests(root)
  const routes = configs.map(configPath => {
    const config = playwrightConfig(root, configPath)
    const testDir = join(dirname(configPath), config.testDir).replaceAll('\\', '/')
    return { configPath, testDir, config, live: live.get(configPath) ?? [] }
  })
  return file => routes.flatMap(({ configPath, testDir, config, live: liveFiles }) => {
    const inside = relative(testDir, file).replaceAll('\\', '/')
    if (inside === '..' || inside.startsWith('../') || inside.startsWith('/')) return []
    // Without testMatch, Playwright takes only these names.
    const names = config.testMatch.length ? config.testMatch : ['**/*.{spec,test}.{ts,tsx,mjs}']
    if (!matchesAny(inside, names) || matchesAny(inside, config.testIgnore)) return []
    const isLive = liveFiles.some(pattern => inside === pattern || inside.endsWith('/' + pattern))
    return [`Playwright (${configPath}${isLive ? ', LIVE=1' : ''})`]
  })
}

function nodeRunners(root: string, knownFiles: string[]): (file: string) => string[] {
  const routes: { packageRoot: string; label: string; patterns: string[] }[] = []
  for (const manifestPath of knownFiles.filter(path => path.endsWith('package.json'))) {
    const manifest = JSON.parse(read(root, manifestPath) || '{}') as { scripts?: Record<string, string> }
    for (const [name, command] of Object.entries(manifest.scripts ?? {})) {
      for (const part of command.split(/\s*&&\s*/)) {
        const words = [...part.matchAll(/"([^"]+)"|'([^']+)'|([^\s]+)/g)].map(match => match[1] ?? match[2] ?? match[3]!)
        const test = words.indexOf('--test')
        if (test < 0 || !words[0]?.endsWith('node')) continue
        const patterns = words.slice(test + 1).filter(word => !word.startsWith('-'))
        routes.push({ packageRoot: dirname(manifestPath), label: `node --test (${manifestPath}, ${name})`, patterns })
      }
    }
  }
  return file => routes.flatMap(({ packageRoot, label, patterns }) => {
    const inside = relative(packageRoot, file).replaceAll('\\', '/')
    if (inside === '..' || inside.startsWith('../') || inside.startsWith('/')) return []
    const selected = patterns.length ? matchesAny(inside, patterns) : /\.test\.mjs$/.test(inside)
    return selected ? [label] : []
  })
}

function pytestRunners(root: string, knownFiles: string[]): (file: string) => string[] {
  const routes = knownFiles.filter(path => path.endsWith('pyproject.toml')).flatMap(path => {
    const testpaths = read(root, path).match(/^\s*testpaths\s*=\s*\[([^\]]*)\]/m)?.[1]
    const folders = testpaths ? [...testpaths.matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1]!) : [dirname(path)]
    return folders.map(testpath => join(dirname(path), testpath).replaceAll('\\', '/'))
  })
  return file => routes.some(dir => file.startsWith(dir + '/')) ? ['pytest'] : []
}

function swiftRunners(root: string, knownFiles: string[]): (file: string) => string[] {
  const routes = knownFiles.filter(path => path.endsWith('Package.swift')).flatMap(path => {
    const source = read(root, path)
    return [...source.matchAll(/\.testTarget\s*\(\s*name:\s*['"]([^'"]+)['"]/g)].map(match =>
      ({ dir: join(dirname(path), 'Tests', match[1]!).replaceAll('\\', '/'), label: `Swift package (${path})` }),
    )
  })
  return file => routes.filter(({ dir }) => file.startsWith(dir + '/')).map(({ label }) => label)
}

function xcodeRunners(root: string, knownFiles: string[]): (file: string) => string[] {
  const project = knownFiles.find(path => path === 'apps/ios/project.yml')
  if (!project) return () => []
  const source = read(root, project)
  const start = source.indexOf('  ISaidDuckUITests:')
  const end = start < 0 ? -1 : source.indexOf('\n  schemes:', start)
  const target = start < 0 ? '' : source.slice(start, end < 0 ? undefined : end)
  const sources = target.match(/\n {4}sources:\n((?: {6}.*\n)+)/)?.[1] ?? ''
  const dirs = [...sources.matchAll(/path:\s*([^\s]+)/g)].map(match => join(dirname(project), match[1]!).replaceAll('\\', '/'))
  return file => dirs.some(dir => file.startsWith(dir + '/')) ? ['Xcode UI tests (apps/ios/project.yml)'] : []
}

function gradleRunners(root: string, knownFiles: string[]): (file: string) => string[] {
  const routes: { dir: string; label: string }[] = []
  for (const settingsPath of knownFiles.filter(path => path.endsWith('settings.gradle.kts') || path.endsWith('settings.gradle'))) {
    const source = read(root, settingsPath)
    const settingsDir = dirname(settingsPath)
    const modules = [...source.matchAll(/\binclude\s*\(([^)]*)\)/g)]
      .flatMap(match => [...match[1]!.matchAll(/['"](:[^'"]+)['"]/g)].map(module => module[1]!))
    for (const module of modules) {
      const name = module.split(':').filter(Boolean).at(-1)!
      const override = source.match(new RegExp(`project\\(\\s*['"]${module.replaceAll(':', '\\:')}['"]\\s*\\)\\.projectDir\\s*=\\s*rootDir\\.resolve\\(['"]([^'"]+)['"]`))?.[1]
      const dir = (override ? join(settingsDir, override) : join(settingsDir, ...module.split(':').filter(Boolean))).replaceAll('\\', '/')
      const buildPath = knownFiles.find(path => path === `${dir}/build.gradle.kts` || path === `${dir}/build.gradle`)
      if (!buildPath) continue
      const build = read(root, buildPath)
      const testDirs = [join(dir, 'src/test'), join(dir, 'src/androidTest'), ...[...build.matchAll(/(?:srcDir\s*\(|kotlin\.directories\s*\+=\s*)['"]([^'"]+)['"]/g)].map(match => join(dir, match[1]!))]
        .map(path => path.replaceAll('\\', '/'))
      for (const testDir of testDirs) routes.push({ dir: testDir, label: `Gradle (${name})` })
    }
  }
  return file => routes.filter(({ dir }) => file.startsWith(dir + '/')).map(({ label }) => label)
}

function advice(file: string): string {
  if (/\.spec\.(?:ts|tsx)$/.test(file)) return 'Put browser tests in web/e2e because no runner takes this file.'
  if (/\.test\.(?:ts|tsx)$/.test(file)) return 'Put Vitest tests in a folder named in vitest.config.ts because no runner takes this file.'
  if (/\.test\.mjs$/.test(file)) return 'Put Node tests in a folder named in a package.json test command because no runner takes this file.'
  if (/\.py$/.test(file)) return 'Put Python tests in a folder named in pyproject.toml because no runner takes this file.'
  if (/\.swift$/.test(file)) return 'Put Swift tests in a Swift package Tests folder or apps/ios/UITests because no runner takes this file.'
  return 'Put Kotlin tests in a Gradle module test source folder because no runner takes this file.'
}

export function check(files: string[], root = process.cwd()): string[] {
  const tests = [...new Set(files.map(path => path.replaceAll('\\', '/')).filter(path => testFile.test(path)))].sort()
  const knownFiles = gitFiles(root)
  const runners = [
    vitestRunners(root), nodeRunners(root, knownFiles), playwrightRunners(root, knownFiles),
    pytestRunners(root, knownFiles), swiftRunners(root, knownFiles), xcodeRunners(root, knownFiles), gradleRunners(root, knownFiles),
  ]
  const rows = tests.map(file => {
    const names = [...new Set(runners.flatMap(runner => runner(file)))]
    return names.length ? `${file}: ${names.join(', ')}` : `${file}: ${advice(file)}`
  })
  rows.unshift(tests.length < 100
    ? `Found ${tests.length} test files. At least 100 are needed.`
    : `Found ${tests.length} test files.`)
  return rows
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/check_test_routes.ts')) {
  const rows = check(gitFiles(process.cwd()))
  console.log(rows.join('\n'))
  process.exitCode = rows.some(row => row.includes('because no runner takes this file.') || row.includes('At least 100 are needed.')) ? 1 : 0
}
