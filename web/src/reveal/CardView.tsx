import { useTeamCard } from '../coach/Cards.tsx'
import { endLine } from '@duck/contracts/lines'
import { attack, ourTurret, perspective } from '../us.ts'
import type { Card, Shown } from '@duck/contracts'
import { useEffect, useState, type ReactNode } from 'react'
import { Standing } from '../art/Figures.tsx'
import { assignedSeat, explainLine, finalLine, newPlan, playerLine, teamGoal } from '../local/lines.ts'
import { sealHolds } from '../local/seal.ts'
import { scored } from '../local/room.ts'
import { Sentences } from '../local/Sentences.tsx'
import type { World } from '../map/route.ts'
import { Poster } from '../ui/Poster.tsx'
import { answerSource } from '../ui/source.ts'
import { SourceTag } from '../ui/SourceTag.tsx'
import { Title } from '../ui/Title.tsx'
import { CARD_USE, clock, share } from '../ui/words.ts'
import { seenEarlier } from './history.ts'
import { cardCaption, cardText, habitCounts, lineSource, type CardRecording } from './say.ts'
import { pictureName, savePicture } from './save.ts'

export const downloadNotice = (name: string) => `Asked your browser to download ${name}.`

const SEATS = [1, 2, 3, 4, 5] as const

/** The one card. It prints on one page, with each player's own line under it. */
export function CardView({ world, roomId, line: supplied, card, shown: sealed, alone = false, recording, below, children }: { world: World; roomId: string; line: string; card: Card; shown: Shown; alone?: boolean; recording?: CardRecording; below?: ReactNode; children?: ReactNode }) {
  const shown = scored(sealed, recording)
  const { habit } = shown
  const repeat = seenEarlier(shown, [], roomId)
  const gone = habit.state === 'dead'
  const us = habit.id === ourTurret
  const line = us ? supplied : explainLine(supplied, card, shown)
  const teamCard = useTeamCard(shown, us || recording ? supplied : endLine(card, habit))
  const words = us ? ['Our change', 'on defence'] : gone && !(recording && card.leftOpen)
    ? ['These notes', 'are old'] : card.leftOpen ? ['Round recap'] : teamGoal(card) ? ['Team plan'] : ['One job.', 'One person.']
  const title = words.join(' ')
  // The player with the job stands beside it. When no seat has it, or it is still open, the coach does.
  const seat = gone || card.leftOpen ? undefined : assignedSeat(card.who)
  const [told, setTold] = useState('')
  const [holds, setHolds] = useState<boolean | null>(null)
  useEffect(() => { let on = true; void sealHolds(roomId, sealed).then((ok) => { if (on) setHolds(ok) }); return () => { on = false } }, [roomId, sealed])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cardText(line, card, shown, alone, repeat, recording) + teamCard.markText)
      setTold('Copied.')
    } catch {
      setTold('Copy did not work. Select the line and copy it by hand.')
    }
  }
  const save = () => savePicture(world, title, line, card, shown, alone, repeat, recording).then((ok) => setTold(ok ? downloadNotice(pictureName(world, habit.team)) : 'Not saved. Print it instead.'), () => setTold('Not saved. Print it instead.'))
  return (
    <Poster {...(seat ? { player: <Standing seat={seat} doing="sees" /> } : { coach: 'listens' as const })} below={below}><div className="print result-card grid gap-4 md:p-4">
      <Title lines={words} size="xl" />
      {us && <p className="m-0 font-bold">{alone ? perspective(alone, shown.answers.length) : attack + '.'} Courtyard, near Bakery door.</p>}
      <div className="grid gap-1">
        <SourceTag {...lineSource(shown, alone, card)} />
        <p className="typed m-0 text-2xl leading-snug font-extrabold">{line}</p>
        <p className="typed m-0 text-base whitespace-pre-line">{cardCaption(shown, alone, repeat, recording, line)}</p>
      </div>
      <CardDetails world={world} shown={shown} card={card} alone={alone} />
      <p className="m-0 text-base">
        {CARD_USE}
        {/* The seal takes a moment to check. Its line keeps its place until then, so no button moves. */}
        {holds !== false && <span className={holds ? undefined : 'invisible'}>{recording ? ` You locked your choices at ${clock(shown.sealedAt)}.` : ` Answers you would be happy with were locked at ${clock(shown.sealedAt)}, before anyone drew.`}</span>}
        {holds === false && ' The answers do not match the seal. Do not trust this card.'}
        {shown.scene.madeUp && ' Made-up teams, map and counts.'}
      </p>
      <div className="result-options flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" className="button" onClick={copy}>Copy for team chat</button>
        <button type="button" className="toggle" onClick={() => print()}>Print it</button>
        <button type="button" className="toggle" onClick={save}>Save as picture</button>
        {children}
        <span role="status">{told}</span>
      </div>
      {teamCard.controls}
    </div>
    <div className="mt-3 print:hidden"><Sentences habit={habit} /></div></Poster>
  )
}

export function CardDetails({ world, shown, card, alone = false, shared = false }: {
  world: World; shown: Shown; card: Card; alone?: boolean; shared?: boolean
}) {
  const { habit, scene: { madeUp } } = shown
  const gone = habit.state === 'dead'
  const us = habit.id === ourTurret
  const answered = shared && shown.answers.length ? { from: 'answered', by: 'one' } as const : answerSource(alone, shown.answers.length)
  return (
    <>
      {gone && !card.leftOpen && !newPlan(card) && <div className="grid gap-1"><SourceTag {...answered} /><p className="typed m-0">The plan was: {finalLine(card)}</p></div>}
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2"><h2 className="m-0 text-xl font-black">Do they still do this?</h2><SourceTag from="counted" madeUp={madeUp} /></div>
        <ul className="counts">
          {habitCounts(habit, card).map(([name, what, c, period]) => (
            <li key={name}><b>{name}</b><span>{what && what + ' in '}{gone && c === card.early ? <s>{share(c)}</s> : share(c)}</span><span>{period}</span></li>
          ))}
        </ul>
        {!shared && <a className="inline-flex min-h-12 items-center justify-self-start text-base font-bold text-deep-sky underline print:hidden" href={`/habits?habit=${encodeURIComponent(habit.id)}&later=1`}>See this habit on the map</a>}
      </div>
      {gone && <p className="m-0">Even if everyone follows the words, the notes can be out of date.</p>}
      {!us && shown.scene.map === world.name && world.places.length > 0 && <section className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2"><h2 className="m-0 text-xl font-black">What each player takes away</h2><SourceTag {...answered} /></div>
        <ul className="typed m-0 grid list-none gap-1 p-0 text-base">{SEATS.map((seat) => <li key={seat}><b>Seat {seat}.</b> {playerLine(seat, card, shown, world.places)}</li>)}</ul>
      </section>}
    </>
  )
}
