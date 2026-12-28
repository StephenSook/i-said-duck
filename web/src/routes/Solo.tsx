import type { Goal } from '@duck/contracts'
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { selected } from '../source/index.ts'
import { exampleFor, madeUp, type Content } from '../content.ts'
import { ourTurret } from '../us.ts'
import { SEATS, apply, newRoom, readRound, viewFor, type ReadRound } from '../local/room.ts'
import { afterLock, recordingFor } from '../local/recorded.ts'
import { endVisit, rememberSentence, reviseSentence } from '../local/library.ts'
import { needsOpen } from '../local/lines.ts'
import { sealHash, secret } from '../local/seal.ts'
import { readLink, useSteps, type Side, type StepLink } from '../local/useSteps.ts'
import { later } from '../ui/later.tsx'
import { GOALS } from '../ui/words.ts'
import { introduce } from '../ui/focus.ts'
import { Start } from './Start.tsx'

// Fetch the next step as soon as the first page has loaded, while the browser draws it.
const Steps = later(() => import('./Steps.tsx').then((m) => m.Steps))

// Fetch as soon as the opening bundle is ready, in parallel with drawing the first page.
export function warmSteps() {
  void Steps.first().catch(() => { /* the step asks again when it opens */ })
}

// Keep the season off the critical path of the ordinary first page.
const OtherMaps = later(() => import('../local/courtyard.ts').then(({ practice }) =>
  function ExtraPractice() { return <Practice choose={practice} /> },
))

export function Solo() {
  const { search, hash } = useLocation()
  const link = readLink(hash)
  const habit = new URLSearchParams(search).get('habit')
  const extra = link ? !madeUp.scenes.some(r => r.scene.id === link.round)
    : habit && !madeUp.scenes.some(r => r.habitId === habit)
  if (!selected && extra) return <OtherMaps.Page />
  return <Practice choose={(id, scene) => selected ? exampleFor(selected.examples, id, scene) : madeUp} />
}

/** Which step of the browser's history we are on. */
const entry = () => `${location.href} ${(history.state as { key?: string } | null)?.key ?? ''}`

/** One device holds the coach and all five seats. */
export function Practice({ choose, together = false }: { together?: boolean; choose: (habitId?: string | null, sceneId?: string) => Content }) {
  const navigate = useNavigate()
  const navigation = useNavigationType()
  const start = (link: StepLink | null, habitId?: string | null) => newRoom(choose(habitId, link?.round), {
    revealAfter: 0, ...(habitId ? { habitId } : {}), ...(link ? { sceneId: link.round } : {}),
  })
  const { step, link, go } = useSteps(choose, start)
  const { room, side } = step
  const [fault, setFault] = useState<string | null>(null)
  const [saved, setSaved] = useState(true)
  const [waiting, setWaiting] = useState(false)
  const busy = useRef(false)
  const top = useRef<HTMLDivElement>(null)
  const coach = viewFor('coach', room)
  const seat = SEATS.find((s) => !room.now.answers.some((a) => a.seat === s)) ?? null
  const roundId = room.now.id
  const recording = recordingFor(room)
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
    if (busy.current) return
    if (msg.type === 'finish' && room.habitId !== ourTurret && room.phase === 'revealed') {
      const reason = needsOpen(msg, room.shown.at(-1)!)
      if (reason) return setFault(reason)
    }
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
        const result = await (await import('../local/replay.ts')).recordedRoom(room, recording)
        if (entry() === from) {
          const shown = result.shown.at(-1)!
          const original = result.recordings[shown.id]?.rounds?.[0]?.shown
          rememberSentence(room.id, original ? { ...shown, reading: original.reading, goals: original.goals } : shown)
          setSaved(go({ room: result, side: '', mine: msg.type === 'lock' ? msg.draft : null }))
        }
      } catch {
        if (entry() === from) setFault('The recording did not load. Try again.')
      } finally {
        setWaiting(false)
        busy.current = false
      }
      return
    }
    const salt = msg.type === 'seal' ? secret() : ''
    const hash = msg.type === 'seal' ? await sealHash(room.id, roundId, msg.wording.trim(), msg.goals, salt) : ''
    const next = apply(room, role, msg, { now: Date.now(), salt, hash })
    busy.current = false
    if ('refused' in next) return setFault(`${next.refused.why} ${next.refused.fix}`)
    // Keep one drawing entry and one reveal entry. Back from the reveal returns to the last pad.
    const result = msg.type === 'lock' ? afterLock(next.room) : next.room
    if (result.phase === 'revealed') rememberSentence(room.id, result.shown.at(-1)!)
    setSaved(go({ room: result, side: '', mine: msg.type === 'finish' ? step.mine : undefined }, msg.type === 'lock' && result.phase === 'drawing' ? 'replace' : 'push'))
  }, [room, roundId, go, recording, step.mine])
  /** Leaves the first page only when the next step is here. The form is locked until then, so what it shows is what is sealed. Without a connection the form stays, with the sentence in it. */
  const now = useRef<typeof room | null>(room)
  useEffect(() => { now.current = room; return () => { now.current = null } }, [room])
  const begin = async (wording: string, goals: Goal[]) => {
    if (!Steps.here()) {
      const from = entry()
      setWaiting(true)
      setFault(null)
      const came = await Steps.first().then(() => true, () => false)
      setWaiting(false)
      // Somebody who left for another page or went Back while waiting is not pulled forward again.
      // The address changes at once, but this page stays on the screen until the other one is loaded. So the address is asked too.
      if (now.current !== room || entry() !== from) return
      if (!came) return setFault('The next page did not load. Check your connection and press again, or reload. Your sentence is kept.')
    }
    await tell('coach', { type: 'seal', roundId, wording, goals })
  }
  const onRead: ReadRound = (id, choice) => {
    const next = readRound(room, id, choice)
    if (next === room) return
    reviseSentence(next.shown.at(-1)!)
    setSaved(go({ ...step, room: next }, 'replace'))
  }
  const show = (page: Side) => go({ room, side: page, mine: step.mine })

  // A link with words in it opens on the drawing. Arrows never travel in a link.
  const opened = useRef<StepLink | null>(null)
  useEffect(() => {
    if (!link || opened.current === link || link.round !== room.now.sceneId) return
    opened.current = link
    void tell('coach', { type: 'seal', roundId, wording: link.words, goals: [GOALS[0]!.goal] })
  }, [link, tell, roundId, room.now.sceneId])

  useEffect(() => { if (!Steps.here()) warmSteps() }, [])
  const restart = (habitId?: string) => {
    if (!habitId) endVisit()
    void navigate(habitId ? '/?habit=' + encodeURIComponent(habitId) : '/together')
  }
  const chooseRecording = (recordingId: string) => setSaved(go({ room: { ...room, now: { ...room.now, recordingId } }, side }, 'replace'))
  const opening = coach.phase === 'writing' && !room.shown.length
  return (
    <div ref={top} className="solo" tabIndex={-1} role={drawing ? 'group' : undefined} aria-label={recording ? 'Your arrow' : drawing ? `Seat ${seat} of 5` : undefined}>
      {opening
        ? <Start key={room.id} content={room.content} passing={!!room.passing} onPass={passing => go({ room: { ...room, passing }, side: '' }, 'replace')} slot={`duck-words-${room.id}-start`} view={coach} fault={fault ?? (step.restarted ? 'We started a new practice because the saved one no longer fits these rounds.' : null)} onHabit={(id) => go({ room: { ...start(null, id), id: room.id }, side: '' }, 'replace')} onGo={begin} waiting={waiting} />
        : <Suspense fallback={<div className={`min-h-screen ${coach.phase === 'coach-waiting' ? 'bg-sun' : 'bg-night'}`} />}><Steps.Page together={together} key={room.id} room={room} side={side} mine={step.mine} waiting={waiting} seat={seat} coach={coach} fault={fault} saved={saved} tell={tell} onRead={onRead} show={show} restart={restart} chooseRecording={chooseRecording} /></Suspense>}
    </div>
  )
}
