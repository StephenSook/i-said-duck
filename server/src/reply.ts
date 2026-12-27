import type { Fault } from '@duck/contracts'

const HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
}
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS })
export const refuse = (status: number, field: string, why: string, fix: string) => json({ field, why, fix } satisfies Fault, status)
