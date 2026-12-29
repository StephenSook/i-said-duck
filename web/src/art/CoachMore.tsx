import { listens, rewrites } from './drawn/coach-more.ts'
import { Drawing } from './Drawing.tsx'

const POSES = { listens, rewrites }

export const CoachMore = ({ pose }: { pose: keyof typeof POSES }) => <Drawing box="0 0 620 1500" art={POSES[pose]} />
