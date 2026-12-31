import type { Shown } from '@duck/contracts'
import { useEffect, useState } from 'react'
import { watchLines } from '../habits/say.ts'
import { localDate } from '../local/library.ts'
import { dates, nice, share } from '../ui/words.ts'

export const marks = ['Saw it', 'Did not see it', 'Could not tell'] as const
export const jobs = ['Done', 'Partly', 'Not done'] as const
type Mark = typeof marks[number]
const slot = 'duck-coach-cards'

export function cardFor({ habit, sealHash, scene }: Pick<Shown, 'habit' | 'sealHash' | 'scene'>, line: string, soloWords?: string) {
  const { team, map, side, ability, later } = habit
  return {
    id: sealHash, habit: habit.id, madeUp: scene.madeUp, line,
    title: `${team}, ${nice(map)}, ${side}, ${ability}`,
    count: `Later matches. ${share(later)}, ${dates(later)}.`,
    watch: watchLines(habit),
    retry: scene.madeUp && soloWords ? { round: scene.id, words: soloWords } : undefined,
  }
}

// The drawing destination of "Try it yourself". A saved result would include the answers.
export function chatEnding({ watch = [], retry, madeUp }: ReturnType<typeof cardFor>, origin = location.origin) {
  const lines = ['', ...watch]
  if (madeUp && retry) {
    const params = new URLSearchParams({ round: retry.round, step: 'draw', words: retry.words })
    lines.push(`Try it yourself: ${origin}/?practice#${params}`)
  }
  return lines.join('\n')
}
export type SavedCard = ReturnType<typeof cardFor> & { saved: string; done?: string; mark?: Mark; marked?: string; job?: typeof jobs[number] }

export function loadCards(): SavedCard[] | null {
  try {
    const rows = JSON.parse(localStorage.getItem(slot) ?? '[]')
    return Array.isArray(rows) && rows.every((r: SavedCard) => r && typeof r.madeUp === 'boolean' &&
      [r.id, r.habit, r.line, r.title, r.count, r.saved].every(x => typeof x === 'string') &&
      (r.done === undefined || typeof r.done === 'string') &&
      (r.watch === undefined || Array.isArray(r.watch) && r.watch.every(x => typeof x === 'string')) &&
      (r.retry === undefined || r.madeUp && r.retry && typeof r.retry.round === 'string' && typeof r.retry.words === 'string') &&
      (r.job === undefined || jobs.includes(r.job)) &&
      Number.isFinite(Date.parse(r.saved)) && (r.mark === undefined && r.marked === undefined ||
        r.mark && marks.includes(r.mark) && r.marked && Number.isFinite(Date.parse(r.marked)))) ? rows : null
  } catch { return null }
}

export function cardsForHabit(cards: SavedCard[], { habit, madeUp }: Pick<SavedCard, 'habit' | 'madeUp'>) {
  return cards.filter(c => c.habit === habit && c.madeUp === madeUp)
}

export function useCards() {
  const [cards, setCards] = useState(loadCards)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const refresh = () => setCards(loadCards())
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])
  function update(card: SavedCard, remove = false) {
    setFailed(!saveCard(card, remove))
    setCards(loadCards())
  }
  return { cards: cards ?? [], update, fault: failed || !cards }
}

export function saveCard(card: SavedCard, remove = false) {
  const cards = loadCards()
  if (!cards) return false
  const next = cards.filter(c => c.id !== card.id)
  if (!remove) next.push(card)
  try {
    localStorage.setItem(slot, JSON.stringify(next))
    return true
  } catch { return false }
}

export function note(c: SavedCard) {
  const seen = c.mark && c.marked ? `${c.mark}, ${localDate(c.marked)}` : ''
  if (!c.job) return seen
  const job = c.job === 'Partly' ? 'partly done' : c.job.toLowerCase()
  return (seen ? seen + '. ' : '') + `Coach marked the job ${job}.`
}
export const markText = (card?: SavedCard) => card && (card.mark || card.job) ? '\nAfter the match. ' + note(card) : ''
