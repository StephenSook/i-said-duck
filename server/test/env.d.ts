import type { Env as WorkerEnv } from '../src/index.ts'

declare global {
  namespace Cloudflare {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- this is how Cloudflare's test types learn our bindings
    interface Env extends WorkerEnv {}
    interface GlobalProps { mainModule: typeof import('../src/index.ts') }
  }
}
