import { execFileSync } from 'node:child_process'

// Tests start pnpm here. npm_execpath is not always set, and it can name npm or a program that Node cannot run.
export function pnpm(args: string[]) {
  const path = process.env.npm_execpath
  const script = path && /pnpm\.[cm]?js$/.test(path) ? path : undefined
  return execFileSync(script ? process.execPath : 'pnpm', script ? [script, ...args] : args, { encoding: 'utf8' })
}
