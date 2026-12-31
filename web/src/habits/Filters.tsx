import { useId, type ReactNode } from 'react'
import { change, extras, menu, read, type Extra, type Look, type Pick4 } from './count.ts'
import type { HabitData } from './join.ts'
import { KIND, WINDOW_PICK, nice } from './say.ts'

export function Choose({ name, value, onPick, children, off = false }: { name: string; value: string; onPick: (value: string) => void; children: ReactNode; off?: boolean }) {
  const id = useId()
  return (
    <div className="hb-pick">
      <label htmlFor={id}>{name}</label>
      <span className="hb-value" aria-hidden="true" />
      <select ref={node => {
        // A native select cannot wrap its value. Keep the native control above a wrapping copy.
        if (node) node.previousElementSibling!.textContent = node.selectedOptions[0]?.text ?? ''
      }} id={id} value={value} disabled={off} onChange={(e) => onPick(e.target.value)}>{children}</select>
    </div>
  )
}

/** Devices first, then recon, smokes, stall and flashes, and the big weapons last. */
export function AbilityOptions({ groups, stands }: { groups: ReturnType<typeof menu>['ability']; stands?: string[] }) {
  return groups.map((g) => (
    <optgroup key={g.kind} label={KIND[g.kind]}>
      {g.list.map((a) => <option key={a.ability} value={a.ability}>{nice(a.ability)}{stands?.includes(a.ability) && ' (standing spot)'}</option>)}
    </optgroup>
  ))
}
/** A link can name something that is not in the list. It stays visible, so the page never says one thing and shows another. */
const Lost = ({ value, list }: { value: string; list: readonly string[] }) => (value && !list.includes(value) ? <option value={value}>{nice(value)}</option> : null)

export function Filters({ look, data, open, onOpen, go, both = false, reader = params => read(params, data) }: { reader?: (params: URLSearchParams) => Look; look: Look; data: HabitData; open: boolean; onOpen: () => void; go: (next: Look) => void; both?: boolean }) {
  const id = useId()
  const set = (key: Pick4 | Extra | 'agent') => (value: string) =>
    // The link is up to date before the page is drawn again, so a second quick pick builds on the first one.
    go(change(reader(new URLSearchParams(location.search)), key, value, data))
  const list = menu(look, data)
  const stands = data.depth?.stands?.filter(s => s.team === look.team && s.map === look.map && s.side === look.side)
  const more = extras(look, data)
  const on = (['agent', 'patch', 'when', 'weapon', 'comp'] as const).filter((k) => look[k]).length
  const extra = (key: Extra, name: string, any: string, say: (v: string) => string) => (
    <Choose name={name} value={look[key]} onPick={set(key)} off={!more[key].length && !look[key]}>
      <option value="">{any}</option>
      <Lost value={look[key]} list={more[key]} />
      {more[key].map((v) => <option key={v} value={v}>{say(v)}</option>)}
    </Choose>
  )
  return (
    <form className="hb-filters" aria-label="Filters" onSubmit={(e) => e.preventDefault()} onKeyDown={e => {
      if (open && e.key === 'Escape') {
        e.currentTarget.querySelector('button')?.focus()
        onOpen()
      }
    }}>
      <button type="button" className="button quiet hb-more" aria-expanded={open} aria-controls={id} onClick={onOpen}>
        {open ? 'Fewer filters' : 'More filters'}{on > 0 && !open && ` (${on} on)`}
      </button>
      {data.madeUp && <span className="tag hb-small">Made-up season</span>}
      <Choose name="Opponent" value={look.team} onPick={set('team')}><Lost value={look.team} list={list.team} />{list.team.map((t) => <option key={t} value={t}>{t}</option>)}</Choose>
      <Choose name="Map" value={look.map} onPick={set('map')}><Lost value={look.map} list={list.map} />{list.map.map((m) => <option key={m} value={m}>{nice(m)}</option>)}</Choose>
      <Choose name={both ? 'Their side' : 'Side'} value={look.side} onPick={set('side')}>{list.side.map((s) => <option key={s} value={s}>{nice(s)}</option>)}</Choose>
      <Choose name={both ? 'Their ability' : 'Ability'} value={look.ability} onPick={set('ability')}>
        {both && <option value="">All</option>}
        <Lost value={look.ability} list={list.ability.flatMap((g) => g.list.map((a) => a.ability))} />
        <AbilityOptions groups={list.ability} stands={stands?.map(s => s.ability).filter(a => a !== look.ability)} />
      </Choose>
      <div id={id} className="hb-extra" hidden={!open}>
        <Choose name={both ? 'Their agent' : 'Agent (character)'} value={look.agent} onPick={set('agent')}>
          <option value="">Any</option>{list.agent.map((a) => <option key={a} value={a}>{nice(a)}</option>)}
        </Choose>
        {data.permissions?.singleRounds !== false && <>
        {extra('patch', 'Patch (game version)', 'Any', (v) => `Patch ${v}`)}
        {extra('when', 'Round time', 'Any', (v) => WINDOW_PICK[v as keyof typeof WINDOW_PICK] ?? v)}
        {extra('weapon', 'Starting weapon', 'Any', nice)}
        {extra('comp', 'Line-up (team characters)', 'Any', (v) => v.split(',').map(nice).join(', '))}
        </>}
      </div>
    </form>
  )
}
