import type { Goal, Seat } from '@duck/contracts'
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { selected } from '../source/index.ts'
import { exampleFor, madeUp, headers, type Content } from '../content.ts'
import type { apply, Room } from '../local/room.ts'
import { SEATS, newRoom, writingView } from '../local/setup.ts'
import { endVisit } from '../local/keep.ts'
import { isOpening, restoreOpening } from '../local/snapshot.ts'
import { readLink, stepId, storedStep, useSteps, type Side, type Step, type StepLink } from '../local/useSteps.ts'
import { later } from '../ui/later.tsx'
import { introduce } from '../ui/focus.ts'
import { RoundScenes } from '../ui/SourceTag.tsx'
import { Start } from './Start.tsx'

type Options = { WayIn?: typeof import('./OtherMaps.tsx').WayIn; together?: boolean; choose: (habitId?: string | null, sceneId?: string) => Content }
type SessionProps = Options & { steps: Map<string, Step>; old: ReturnType<typeof storedStep> }
const failed = 'The next page did not load. Check your connection and press again, or reload. Your sentence is kept.'
let play: typeof import('./Steps.tsx') | undefined
const Steps = later<SessionProps>(async () => {
  play = await import('./Steps.tsx')
  // Warm the result map for offline practice without holding up the first seat.
  const warm = () => { void import('../reveal/Picture.tsx').catch(() => { /* The reveal retries. */ }) }
  if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 1000 })
  else warm()
  return Session
})
let restore: typeof import('../local/pack.ts').restore | undefined
const Resume = later<SessionProps>(async () => {
  const [, pack] = await Promise.all([Steps.first(), import('../local/pack.ts')])
  restore = pack.restore
  return Session
})
// A link or a reload that opens on a result asks for every file it needs at once.
const after = () => import('./After.tsx')
const withResult = async (first: Promise<unknown>) => {
  await Promise.all([first, after()])
  await play!.rest()
  return Session
}
const Result = later<SessionProps>(() => withResult(Steps.first()))
const ResumeResult = later<SessionProps>(() => withResult(Resume.first()))

// Keep the season off the critical path of the ordinary first page.
let maps: typeof import('./OtherMaps.tsx') | undefined
const OtherMaps = later(async () => {
  maps = await import('./OtherMaps.tsx')
  return maps.OtherMaps
})
const chooseRound: Options['choose'] = (id, scene) => selected ? exampleFor(selected.examples, id, scene) : maps?.practice(id, scene) ?? madeUp

const Tour = later(() => import('./Tour.tsx').then(m => m.Tour))
const Example = later(() => after().then(m => m.Example))
const Recorded = later(() => import('../local/recordingMaps.ts').then(({ recordings }) =>
  function RecordedPractice() { return <Practice choose={() => recordings} /> },
))
const moment = <p className="card" role="status">One moment</p>

export function Solo() {
  const { search, hash } = useLocation()
  const link = window.duckDraft ? null : readLink(hash)
  const params = new URLSearchParams(search)
  const habit = params.get('habit')
  const extra = link ? !madeUp.scenes.some(r => r.scene.id === link.round)
    : habit && !madeUp.scenes.some(r => r.habitId === habit)
  const [fromLink] = useState(!selected && !!extra)
  const run = params.get('recording')
  const page = hash === '#tour' ? Tour
    : params.get('example') === 'reveal' ? Example
      : run && headers[Number(run)] && !window.duckDraft ? Recorded
        : fromLink || (!selected && extra && !maps) ? OtherMaps : null
  if (page) return <Suspense fallback={moment}><page.Page /></Suspense>
  return <Practice choose={chooseRound} WayIn={maps?.WayIn} />
}

/** Which step of the browser's history we are on. */
const entry = () => `${location.href} ${(history.state as { key?: string } | null)?.key ?? ''}`

/** One device holds the coach and all five seats. */
export function Practice(props: Options) {
  const { state, hash } = useLocation()
  const [steps] = useState(() => new Map<string, Step>())
  // Keep the same wrapper after a reload. Switching it on the first lock would reset focus.
  const id = stepId(state)
  const old = useMemo(() => id && !steps.has(id) ? storedStep(id) : null, [id, steps])
  const saved = old?.room && !isOpening(old.room)
  const link = readLink(hash)
  const needed = window.duckDraft ? null
    : saved ? old.room.phase === 'drawing' ? Resume : ResumeResult
      : link ? link.step === 'draw' ? Steps : Result : null
  const [initial] = useState(needed)
  const ready = saved ? restore : play
  const Page = (ready ? initial : needed)?.Page ?? Session
  return <Suspense fallback={moment}>
    <Page {...props} steps={steps} old={old} />
  </Suspense>
}

function Session({ choose, WayIn, together = false, steps, old }: SessionProps) {
  const { search } = useLocation()
  const start = (link: StepLink | null, habitId?: string | null) => {
    const content = choose(habitId, link?.round)
    const room = newRoom(content, { revealAfter: 0, habitId: habitId ?? undefined, sceneId: link?.round })
    if (link) room.now.recordingId = link.run ?? new URLSearchParams(search).get('recording') ?? undefined
    return room
  }
  const session = useSteps(steps, (packed, mine) => {
    const content = choose(packed.habitId)
    if (!isOpening(packed)) return restore!(packed, content, mine)
    if (mine) throw Error('Unexpected drawing in saved opening')
    return { room: restoreOpening(packed, content) }
  }, start, old)
  return <Round {...session} start={start} WayIn={WayIn} together={together} />
}

export function Round({ step, link, go, start, WayIn, together, tour }: ReturnType<typeof useSteps> & {
  start: (link: StepLink | null, habitId?: string) => Room
  WayIn?: Options['WayIn']; together?: boolean; tour?: boolean
}) {
  const navigate = useNavigate()
  const navigation = useNavigationType()
  const { room, side, saved = true } = step
  const [fault, setFault] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const busy = useRef(false)
  const top = useRef<HTMLDivElement>(null)
  const coach = room.phase === 'writing' ? writingView(room) : play!.viewFor('coach', room)
  const [picked, take] = useState<{ room: Room; seat: Seat } | null>(null)
  const seat = picked?.room === room ? picked.seat : SEATS.find(s => !room.now.answers.some(a => a.seat === s)) ?? null
  const roundId = room.now.id
  const recording = play?.recordingFor(room)
  const where = `${coach.phase}-${seat}-${room.shown.length}-${side}`
  const drawing = coach.phase === 'coach-waiting' && seat !== null
  const previous = useRef(navigation === 'PUSH' ? '' : where)
  useLayoutEffect(() => {
    if (!tour && top.current && previous.current !== where) {
      window.scrollTo(0, 0)
      if (drawing) top.current.focus({ preventScroll: true })
      else introduce(top.current)
    }
    previous.current = where
    setFault(null)
  }, [where, drawing, tour])

  const tell = useCallback(async (...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) => {
    if (busy.current || !play) return
    busy.current = true
    try {
      await play.advance(role, msg, { step, link, go, entry, setWaiting, setFault, failed })
    } finally {
      busy.current = false
    }
  }, [step, go, link])
  /** Leaves the first page only when the next step is here. The form is locked until then, so what it shows is what is sealed. Without a connection the form stays, with the sentence in it. */
  const now = useRef<typeof room | null>(room)
  useEffect(() => { now.current = room; return () => { now.current = null } }, [room])
  const load = async (page: { first: () => Promise<unknown> }, message: string) => {
    const from = entry()
    setWaiting(true)
    const came = await page.first().then(() => true, () => false)
    setWaiting(false)
    // The old form can stay on screen after Back until the new page is here.
    if (now.current !== room || entry() !== from) return false
    if (!came) setFault(message)
    return came
  }
  const begin = async (wording: string, goals: Goal[]) => {
    if (Steps.here() || await load(Steps, failed)) await tell('coach', { type: 'seal', roundId, wording, goals })
  }
  const changeRound = async (id: string) => {
    if (!selected && !maps && !madeUp.scenes.some(s => s.habitId === id) &&
      !await load(OtherMaps, 'The map did not load. Pick it again.')) return
    setFault(null)
    go({ room: { ...start(null, id), id: room.id }, side: '' }, 'replace')
  }
  const onRead = (room: Room) => go({ ...step, room }, 'replace')
  const show = (page: Side) => go({ room, side: page, mine: step.mine })

  // Rebuild from the public round and words only.
  const opened = useRef<StepLink | null>(null)
  useEffect(() => {
    if (!link || opened.current === link || link.round !== room.now.sceneId) return
    opened.current = link
    void tell('coach', { type: 'seal', roundId, wording: link.words, goals: link.goals })
  }, [link, tell, roundId, room.now.sceneId])

  // Fetch the pad once the form works. The pad fetches the result screens.
  useEffect(() => {
    if (!Steps.here()) void Steps.first().catch(() => { /* begin retries with the form still open */ })
  }, [])
  const restart = (habitId?: string) => {
    if (!habitId) endVisit()
    void navigate(habitId ? '/?habit=' + encodeURIComponent(habitId) : '/together')
  }
  const chooseRecording = (recordingId: string) => go({ room: { ...room, now: { ...room.now, recordingId } }, side }, 'replace')
  const opening = coach.phase === 'writing' && !room.shown.length
  return (
    <div ref={top} className="solo" tabIndex={-1} role={drawing ? 'group' : undefined} aria-label={recording ? 'Your arrow' : drawing ? `Seat ${seat} of 5` : undefined}>
      {opening
        ? <Start key={room.id} content={room.content} passing={!!room.passing} onPass={passing => go({ room: { ...room, passing }, side: '' }, 'replace')} slot={`duck-words-${room.id}-start`} view={coach} retry={fault === failed} fault={fault ?? (step.restarted ? 'We started a new practice because the saved one no longer fits these rounds.' : null)} onHabit={changeRound} onGo={begin} waiting={waiting}>
            {WayIn && <WayIn room={room} waiting={waiting} go={go} />}
          </Start>
        : play && <RoundScenes.Provider value={room.content.scenes}>
          <play.Steps together={together} key={room.id} room={room} side={side} mine={step.mine} waiting={waiting} seat={seat}
            take={room.passing ? seat => take({ room, seat }) : undefined}
            coach={coach} fault={fault} saved={saved} tell={tell} onRead={onRead} show={show} restart={restart} chooseRecording={chooseRecording} />
        </RoundScenes.Provider>}
    </div>
  )
}
