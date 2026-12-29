import type { Goal } from '@duck/contracts'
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
  return Session
})
let restore: typeof import('../local/pack.ts').restore | undefined
const Resume = later<SessionProps>(async () => {
  const [, pack] = await Promise.all([Steps.first(), import('../local/pack.ts')])
  restore = pack.restore
  return Session
})
// A link or a reload that opens on a result asks for every file it needs at once.
const withResult = async (first: Promise<unknown>) => {
  await Promise.all([first, import('./After.tsx')])
  await play!.rest()
  return Session
}
const Result = later<SessionProps>(() => withResult(Steps.first()))
const ResumeResult = later<SessionProps>(() => withResult(Resume.first()))

// Keep the season off the critical path of the ordinary first page.
const OtherMaps = later(() => import('./OtherMaps.tsx').then(m => m.OtherMaps))

const Example = later(() => import('./After.tsx').then(m => m.Example))
const Recorded = later(() => import('../local/recordingMaps.ts').then(({ recordings }) =>
  function RecordedPractice() { return <Practice choose={() => recordings} /> },
))
const moment = <p className="card" role="status">One moment</p>

export function Solo() {
  const { search, hash } = useLocation()
  const link = window.duckDraft ? null : readLink(hash)
  const params = new URLSearchParams(search)
  if (params.get('example') === 'reveal') return <Suspense fallback={moment}><Example.Page /></Suspense>
  const run = params.get('recording')
  if (run && headers[Number(run)] && !window.duckDraft) return <Suspense fallback={moment}><Recorded.Page /></Suspense>
  const habit = params.get('habit')
  const extra = link ? !madeUp.scenes.some(r => r.scene.id === link.round)
    : habit && !madeUp.scenes.some(r => r.habitId === habit)
  if (!selected && extra) return <Suspense fallback={moment}><OtherMaps.Page /></Suspense>
  return <Practice choose={(id, scene) => selected ? exampleFor(selected.examples, id, scene) : madeUp} />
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
  const navigate = useNavigate()
  const navigation = useNavigationType()
  const { search } = useLocation()
  const start = (link: StepLink | null, habitId?: string | null) => {
    const content = choose(habitId, link?.round)
    const room = newRoom(content, { revealAfter: 0, habitId: habitId ?? undefined, sceneId: link?.round })
    if (link) room.now.recordingId = link.run ?? new URLSearchParams(search).get('recording') ?? undefined
    return room
  }
  const { step, link, go } = useSteps(steps, (packed, mine) => {
    const content = choose(packed.habitId)
    if (!isOpening(packed)) return restore!(packed, content, mine)
    if (mine) throw Error('Unexpected drawing in saved opening')
    return { room: restoreOpening(packed, content) }
  }, start, old)
  const { room, side, saved = true } = step
  const [fault, setFault] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const busy = useRef(false)
  const top = useRef<HTMLDivElement>(null)
  const coach = room.phase === 'writing' ? writingView(room) : play!.viewFor('coach', room)
  const seat = SEATS.find((s) => !room.now.answers.some((a) => a.seat === s)) ?? null
  const roundId = room.now.id
  const recording = play?.recordingFor(room)
  const where = `${coach.phase}-${seat}-${room.shown.length}-${side}`
  const drawing = coach.phase === 'coach-waiting' && seat !== null
  const previous = useRef(navigation === 'PUSH' ? '' : where)
  useLayoutEffect(() => {
    if (top.current && previous.current !== where) {
      window.scrollTo(0, 0)
      if (drawing) top.current.focus({ preventScroll: true })
      else introduce(top.current)
    }
    previous.current = where
    setFault(null)
  }, [where, drawing])

  const tell = useCallback(async (...[role, msg]: [Parameters<typeof apply>[1], Parameters<typeof apply>[2]]) => {
    if (busy.current || !play) return
    const { apply, afterLock, rememberResult, sealHash, secret } = play
    busy.current = true
    if (recording && (msg.type === 'lock' || msg.type === 'reveal')) {
      // The visitor's arrow never enters this room, but it must be one that the room would take.
      const tried = msg.type === 'lock' ? apply(room, role, msg, { now: Date.now() }) : null
      if (tried && 'refused' in tried) {
        busy.current = false
        return setFault(`${tried.refused.why} ${tried.refused.fix}`)
      }
      const from = entry()
      setWaiting(true)
      try {
        const { recordedRoom } = await play.replay()
        const result = await recordedRoom(room, recording)
        if (entry() === from) {
          rememberResult(result)
          go({ room: result, side: '', mine: msg.type === 'lock' ? msg.draft : null })
        }
      } catch {
        if (entry() === from) setFault('The recording did not load. Try again.')
      } finally {
        setWaiting(false)
        busy.current = false
      }
      return
    }
    const from = entry()
    const salt = msg.type === 'seal' ? secret() : ''
    const hash = msg.type === 'seal' ? await sealHash(room.id, roundId, msg.wording.trim(), msg.goals, salt) : ''
    const next = apply(room, role, msg, { now: Date.now(), salt, hash })
    if (msg.type === 'seal' && link && 'room' in next) {
      const shared = await play.sharedStep(next.room, link).catch(() => null)
      busy.current = false
      if (entry() !== from) return
      if (!shared) return setFault(failed)
      go(shared, 'replace')
      return
    }
    busy.current = false
    if ('refused' in next) return setFault(`${next.refused.why} ${next.refused.fix}`)
    // Replace the question with the reveal so Back still returns to the last pad.
    const result = msg.type === 'reason' ? afterLock(next.room) : next.room
    if (result.phase === 'revealed') rememberResult(result)
    const replace = msg.type === 'lock'
      ? result.passing || result.now.answers.length < SEATS.length
      : !room.passing && room.phase === 'drawing' && room.now.answers.length === SEATS.length
    go({ room: result, side: '', mine: msg.type === 'finish' ? step.mine : undefined }, replace ? 'replace' : 'push')
  }, [room, roundId, go, recording, step.mine, link])
  /** Leaves the first page only when the next step is here. The form is locked until then, so what it shows is what is sealed. Without a connection the form stays, with the sentence in it. */
  const now = useRef<typeof room | null>(room)
  useEffect(() => { now.current = room; return () => { now.current = null } }, [room])
  const begin = async (wording: string, goals: Goal[]) => {
    if (!Steps.here()) {
      const from = entry()
      setWaiting(true)
      const came = await Steps.first().then(() => true, () => false)
      setWaiting(false)
      // Somebody who left for another page or went Back while waiting is not pulled forward again.
      // The address changes at once, but this page stays on the screen until the other one is loaded. So the address is asked too.
      if (now.current !== room || entry() !== from) return
      if (!came) return setFault(failed)
    }
    await tell('coach', { type: 'seal', roundId, wording, goals })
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
        ? <Start key={room.id} content={room.content} passing={!!room.passing} onPass={passing => go({ room: { ...room, passing }, side: '' }, 'replace')} slot={`duck-words-${room.id}-start`} view={coach} retry={fault === failed} fault={fault ?? (step.restarted ? 'We started a new practice because the saved one no longer fits these rounds.' : null)} onHabit={id => go({ room: { ...start(null, id), id: room.id }, side: '' }, 'replace')} onGo={begin} waiting={waiting}>
            {WayIn && <WayIn room={room} waiting={waiting} go={go} />}
          </Start>
        : play && <RoundScenes.Provider value={room.content.scenes}>
          <play.Steps together={together} key={room.id} room={room} side={side} mine={step.mine} waiting={waiting} seat={seat} coach={coach} fault={fault} saved={saved} tell={tell} onRead={onRead} show={show} restart={restart} chooseRecording={chooseRecording} />
        </RoundScenes.Provider>}
    </div>
  )
}
