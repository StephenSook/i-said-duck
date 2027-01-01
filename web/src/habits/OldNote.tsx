import { useId, useState } from 'react'
import { check, menu, smallSample, type Look, type Note } from './count.ts'
import type { HabitData } from './join.ts'
import { AbilityOptions, Choose } from './Filters.tsx'
import { near, nice, period, plain, rate } from './say.ts'
import { middle } from './cluster.ts'
import { blockingWord, matchNote, sheetNote } from './coach.ts'

const WORD = { true: 'Still true.', unclear: 'Not clear.', gone: 'Mostly gone.', 'no-count': 'No count.' } as const
const LIMIT = 40
type Show = (note: Note) => void

/** She picks what her note says. What she types is only for her eyes: it stays in this page and is never sent or saved. */
export function OldNote({ look, data, onShow }: { look: Look; data: HabitData; onShow: Show }) {
  const id = useId()
  const [picked, setPicked] = useState<Note | null>(null)
  const [text, setText] = useState('')
  const [asked, setAsked] = useState(false)
  const habitKey = JSON.stringify([look.team, look.map, look.side, look.ability])
  const [previous, setPrevious] = useState(habitKey)
  if (previous !== habitKey) {
    setPrevious(habitKey)
    setText('')
    setPicked(null)
    setAsked(false)
  }
  const lines = text.split(/\r\n?|\n/).filter(line => line.trim())
  const sheet = lines.length > 1
  const match = !sheet && lines.length ? matchNote(text, data, look.map) : null
  const blocked = match && blockingWord(match, 'single')
  const named = picked || !match || (!blocked && Object.keys(match.picks).length > 0)
  const note: Note = picked ?? { team: look.team, map: look.map, side: look.side, ability: look.ability, place: '', ...match?.picks }
  const set = (key: keyof Note) => (value: string) => {
    setPicked({ ...note, ...(key === 'map' && { place: '' }), [key]: value })
    if (blocked) setAsked(false)
  }
  const list = menu({ map: note.map, agent: '' }, data)
  return (
    <form className="grid gap-3" aria-label="Check an old note" onSubmit={(e) => { e.preventDefault(); setAsked(true) }}>
      <label htmlFor={id} className="grid gap-1"><span>Paste up to {LIMIT} notes, one per line. They stay on this page.</span>
        <textarea id={id} className="field" rows={sheet ? 5 : 2} value={text} autoComplete="off" spellCheck={false}
          placeholder="Team, map, side, ability, place (optional)"
          onChange={e => { setText(e.target.value); setPicked(null); setAsked(false) }} />
      </label>
      {lines.length > LIMIT && <p role="status" className="m-0">Only the first {LIMIT} notes will be checked.</p>}
      {match && <div role="status" className="text-base wrap-anywhere">
        <b>Matched</b> {Object.values(match.picks).map(nice).join(', ') || 'Nothing'}.{' '}
        <b>Did not match</b> {match.left.join(' ') || 'Nothing'}.
      </div>}
      {!sheet && <div className="hb-note">
        <Choose name="Opponent" value={note.team} onPick={set('team')}>{!list.team.includes(note.team) && <option>{note.team}</option>}{list.team.map((t) => <option key={t}>{t}</option>)}</Choose>
        <Choose name="Map" value={note.map} onPick={set('map')}>{!list.map.includes(note.map) && <option value={note.map}>{nice(note.map)}</option>}{list.map.map((m) => <option key={m} value={m}>{nice(m)}</option>)}</Choose>
        <Choose name="Side" value={note.side} onPick={set('side')}>{list.side.map((s) => <option key={s} value={s}>{nice(s)}</option>)}</Choose>
        <Choose name="Ability" value={note.ability} onPick={set('ability')}>
          {!list.ability.some((g) => g.list.some((a) => a.ability === note.ability)) && <option value={note.ability}>{nice(note.ability)}</option>}<AbilityOptions groups={list.ability} />
        </Choose>
        <Choose name="Near" value={note.place} onPick={set('place')}><option value="">Any place</option>{data.worlds[note.map]?.places.map((p) => <option key={p.name}>{p.name}</option>)}</Choose>
      </div>}
      <button type="submit" className="button justify-self-start">{sheet ? 'Check these notes' : blocked && picked ? 'Check menu choices' : 'Check this note'}</button>
      <div aria-live="polite">
        {asked && (sheet ? <ol className="m-0 list-decimal pl-5">
          {lines.slice(0, LIMIT).map((line, i) => <li key={i}>
            {line}
            <Verdict note={sheetNote(line, data)} data={data} onShow={onShow} />
          </li>)}
        </ol> : <Verdict note={named ? note : null} blocked={blocked} data={data} onShow={onShow} />)}
      </div>
    </form>
  )
}

export function Verdict({ note, blocked, data, onShow }: { note: Note | null; blocked?: string | null; data: HabitData; onShow: Show }) {
  if (!note) return <div className="hb-open" data-note="unmatched">
    <b>Could not match this line.</b>
    {blocked && <span>Take out "{blocked}" or use the menus.</span>}
  </div>
  const { word, habit, elsewhere } = check(note, data)
  const label = word === 'no-count' ? WORD[word] : !habit!.later.rounds ? 'Not tested yet.' : smallSample(habit!) ? 'Too few rounds.' : WORD[word]
  return <div className="hb-open" data-note={word}>
    <b className="text-xl">{label}</b>
    {word === 'gone' && !smallSample(habit!) && <span>Your notes on {note.team} are out of date.</span>}
    {word === 'no-count'
      ? <span>{elsewhere ? `We count their ${plain(note.ability)} near ${near(middle(habit!.spot), note.map, data)}, not near ${note.place}.` : `We have no habit for the ${nice(note.ability)} of ${note.team} here, so we cannot say.`}</span>
      : <><span>Later matches: {rate(habit!.later)}, {period(habit!, 'later')}.</span><span>Before: {rate(habit!.early)}, {period(habit!, 'early')}.</span></>}
    {habit && <button type="button" className="toggle justify-self-start" onClick={() => onShow(note)}>Show it on the map</button>}
  </div>
}
