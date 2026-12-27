import { useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Draft } from '@duck/contracts'
import { pointAlong, pathLength } from '@duck/reader'
import constants from '@duck/contracts/constants.json'
import { madeUp } from '../../web/src/content.ts'
import { DrawPad } from '../../web/src/draw/DrawPad.tsx'
import { MapView, Arrow, Spot } from '../../web/src/map/MapView.tsx'
import {
  abilities,
  blank,
  complete,
  fresh,
  owner,
  parse,
  prompts,
  record,
  seats,
  validateDraft,
  type Row,
  type Session,
} from '../../reader/cases/format.ts'
import { PadContext } from './context.ts'
import './style.css'

const key = 'duck.marks.v1'
function load() {
  try {
    const saved = localStorage.getItem(key)
    return { data: saved ? parse(saved) : fresh(), error: '' }
  } catch {
    return { data: fresh(), error: 'Could not open saved drawings. Import a backup before drawing again.' }
  }
}
const start = load()
function download(data: Session) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = 'duck-marks.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
function App() {
  const [data, set] = useState(start.data)
  const [error, warn] = useState(start.error)
  const [fault, tell] = useState('')
  const [revision, reset] = useState(0)
  const history = useRef<Session[]>([])
  const file = useRef<HTMLInputElement>(null)
  const { index, rows } = data
  const r = rows[index]!
  const { seat, answers, mark: m } = r
  const { scene, entryAt, spot, spotLevel, habitId } = record(index)
  const wording = prompts[index]!
  const total = rows.filter((x) => x.done).length
  const round = {
    roundEndsAt: entryAt + constants.openWindow,
    id: scene.id,
    scene,
    wording,
    notes: { habitId, spot, spotLevel, text: wording, early: madeUp.habits.find((h) => h.id === habitId)!.early },
    sealHash: '',
    sealedAt: '',
  }
  function change(next: Session, remember = true, remount = false) {
    if (remember) {
      history.current.push(data)
      if (history.current.length > 100) history.current.shift()
    }
    try {
      localStorage.setItem(key, JSON.stringify(next))
      warn('')
    } catch {
      warn('Not saved. Export a copy before closing.')
    }
    set(next)
    tell('')
    if (remount) reset((v) => v + 1)
  }
  function patch(p: Partial<Row>, remember = true, remount = false) {
    const copy = rows.slice()
    copy[index] = { ...r, done: false, ...p }
    change({ ...data, rows: copy }, remember, remount)
  }
  function next(done: boolean) {
    const copy = rows.slice()
    if (done) copy[index] = { ...r, done: true }
    let i = (index + 1) % 40
    while (i !== index && copy[i]!.done) i = (i + 1) % 40
    change({ ...data, rows: copy, index: i }, true, true)
    window.scrollTo(0, 0)
  }
  function lock(d: Draft) {
    try {
      validateDraft(d, index, seat)
    } catch {
      tell('Try a shorter route, or draw a clear line from your dot.')
      return
    }
    const { hold: _, ...drawing } = d
    const list = [...answers.filter((a) => a.seat !== seat), { ...drawing, seat, roundId: scene.id }].sort(
      (a, b) => a.seat - b.seat,
    )
    patch({ answers: list, review: true, draft: null, mark: blank() })
    window.scrollTo(0, 0)
  }
  function choices(field: 'seats' | 'usedAbility', question: string) {
    const chosen = m[field]
    return (
      <section role="group" aria-label={question}>
        <strong>{question}</strong>
        <div className="row">
          <button aria-pressed={chosen?.length === 0} onClick={() => patch({ mark: { ...m, [field]: [] } })}>
            Nobody
          </button>
          {answers.map(({ seat: s }) => (
            <button
              key={s}
              aria-pressed={!!chosen?.includes(s)}
              onClick={() => {
                const list = chosen?.includes(s)
                  ? chosen.filter((x) => x !== s)
                  : [...(chosen ?? []), s].sort()
                patch({ mark: { ...m, [field]: list.length ? list : null } })
              }}
            >
              {s}
            </button>
          ))}
          {field === 'seats' && chosen?.length ? <b>{owner(chosen) === 'one' ? 'One' : 'Many'}</b> : null}
        </div>
      </section>
    )
  }
  return (
    <>
      <header>
        <span>Made up. All five are you.</span>
        <strong>{total} of 40 marked</strong>
        <progress aria-label="Situations marked" max={40} value={total} />
        <button onClick={() => file.current?.click()}>Import</button>
        <input
          ref={file}
          hidden
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              const imported = parse(await f.text())
              if (confirm('Replace this session with the imported drawings?')) change(imported, true, true)
            } catch {
              warn('Cannot read this file. Choose a marks export. Your drawings are unchanged.')
            }
          }}
        />
        <button onClick={() => download(data)}>Export</button>
      </header>
      {error && <p role="alert">{error}</p>}
      {total === 40 ? (
        <>
          <h1>All 40 marked.</h1>
          <p>Export your drawings and marks in one file.</p>
          <button className="primary" onClick={() => download(data)}>
            Export all 40
          </button>
          <button onClick={() => patch({})}>Review last mark</button>
        </>
      ) : (
        <>
          <h1>{wording}</h1>
          <nav>
            <select
              aria-label="Situation"
              value={index}
              onChange={(e) => change({ ...data, index: Number(e.target.value) }, true, true)}
            >
              {rows.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id + 1} {x.done ? 'marked' : x.answers.length || x.draft ? 'started' : 'of 40'}
                </option>
              ))}
            </select>
            <b>Bell at {entryAt} s</b>
            <button
              disabled={!history.current.length}
              onClick={() => change(history.current.pop()!, false, true)}
            >
              Undo
            </button>
            <button onClick={() => next(false)}>Skip</button>
          </nav>
          <article>
            <div className="tabs row" role="group" aria-label="Drawing seats">
              <strong>{r.review ? 'Seats' : 'Seat'}</strong>
              {seats.map((s) => (
                <button
                  key={s}
                  aria-pressed={!r.review && s === seat}
                  onClick={() => {
                    const a = answers.find((x) => x.seat === s)
                    if (!r.review && seat === s) return
                    if (r.draft && !confirm('Discard this unfinished path and switch seats?')) return
                    patch(
                      {
                        seat: s,
                        review: false,
                        draft: a ? { ...(a.path.length === 1 && { hold: true as const }), path: a.path, stamp: a.stamp, leaveAt: a.leaveAt, endLevel: 0 } : null,
                      },
                      true,
                      true,
                    )
                  }}
                  className={answers.some((a) => a.seat === s) ? 'drawn' : ''}
                >
                  {s}
                </button>
              ))}
            </div>
            {!r.review ? (
              <PadContext.Provider
                value={{
                  initial: r.draft,
                  save: (d) => {
                    if (!d.path.length && !d.stamp && !d.leaveAt && !r.draft) return
                    if (JSON.stringify(d) === JSON.stringify(r.draft)) return
                    patch(
                      { draft: d },
                      !r.draft ||
                        d.path === r.draft.path ||
                        d.path.length <= r.draft.path.length ||
                        d.path[1] !== r.draft.path[1],
                    )
                  },
                }}
              >
                <DrawPad
                  key={revision}
                  world={madeUp.world}
                  round={round}
                  seat={seat}
                  places={madeUp.places[scene.id]!}
                  roundEndsAt={round.roundEndsAt}
                  abilities={abilities}
                  onLock={lock}
                  fault={fault || null}
                >
                  <strong>Drag from your dot or choose a place.</strong>
                  <button
                    onClick={() => {
                      const { x, y } = scene.players.find((p) => p.seat === seat)!
                      lock({ path: [{ x, y }], stamp: null, leaveAt: 0, endLevel: 0 })
                    }}
                  >
                    Stay put
                  </button>
                  {answers.length > 0 && (
                    <button onClick={() => patch({ review: true, draft: null })}>Back to marks</button>
                  )}
                  {answers.some((a) => a.seat === seat) && (
                    <button
                      onClick={() => {
                        const remaining = answers.filter((a) => a.seat !== seat)
                        patch(
                          { answers: remaining, review: remaining.length > 0, draft: null, mark: blank() },
                          true,
                          true,
                        )
                      }}
                    >
                      Remove seat {seat}
                    </button>
                  )}
                </DrawPad>
              </PadContext.Provider>
            ) : (
              <div className="review">
                <div>
                  <MapView
                    world={madeUp.world}
                    scene={scene}
                    label="Your paths and ability marks"
                    clear={spot}
                  >
                    <Spot points={spot} word="Ring" />
                    {answers.map((a) => {
                      const p = pointAlong(a.path, a.stamp?.at ?? 0)
                      return (
                        <g key={a.seat}>
                          <Arrow seat={a.seat} path={a.path} label={false} />
                          {a.stamp && (
                            <rect
                              x={p.x - 1.5}
                              y={p.y - 1.5}
                              width="3"
                              height="3"
                              fill="#ffc93c"
                              stroke="#0a1a33"
                              strokeWidth=".5"
                            />
                          )}
                        </g>
                      )
                    })}
                  </MapView>
                  {answers.map((a) => (
                    <div key={a.seat}>
                      <b>Seat {a.seat}</b>{' '}
                      {a.path.length === 1
                        ? 'Stayed put'
                        : `Left at ${a.leaveAt} s, finished at ${(a.leaveAt + pathLength(a.path) / constants.runSpeed).toFixed(1)} s`}{' '}
                      {a.stamp?.ability}
                    </div>
                  ))}
                </div>
                <div className="marks">
                  <b>Choose a seat above to add or edit a path.</b>
                  {choices('seats', 'Who got to the ring in time?')}
                  {choices('usedAbility', 'Who used an ability there?')}
                  <section role="group" aria-label="Plans">
                    <strong>How many different plans?</strong>
                    <div className="row">
                      {answers.map((_, i) => (
                        <button
                          key={i}
                          aria-pressed={m.plans === i + 1}
                          onClick={() => patch({ mark: { ...m, plans: i + 1 } })}
                        >
                          {i + 1}
                        </button>
                      ))}
                    </div>
                  </section>
                  <label>
                    <input
                      type="checkbox"
                      checked={m.unsure}
                      onChange={() => patch({ mark: { ...m, unsure: !m.unsure } })}
                    />{' '}
                    I am not sure
                  </label>
                  <button className="primary" disabled={!complete(m)} onClick={() => next(true)}>
                    Save and continue
                  </button>
                </div>
              </div>
            )}
          </article>
        </>
      )}
      <footer>About 25 minutes. Only mark seats you drew. {error ? '' : 'Saved in this browser.'}</footer>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
