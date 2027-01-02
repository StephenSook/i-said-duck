// The screens after the last arrow. Steps.tsx asks for them once seat 1 can draw.
import { useContext, useEffect, type ReactNode } from 'react'
import type { Shown } from '@duck/contracts'
import { rememberSentence, reviseSentence } from '../local/library.ts'
import { MAX_ROUNDS, recordOf, scored, readRound, type ReadRound } from '../local/room.ts'
import { rewrites, runLabel } from '../local/recorded.ts'
import { habitLine } from '../ui/habitLine.ts'
import { dates, GOALS, share } from '../ui/words.ts'
import { takeResult, type StepProps } from './Steps.tsx'
import { anotherHabit } from '../local/courtyard.ts'
import { oldSetup } from '../local/opening.ts'
import { NextRound } from '../local/NextRound.tsx'
import { selected } from '../source/index.ts'
import { OtherMaps } from './Solo.tsx'
import { shareable } from '../local/share.ts'
import { countLine } from '../local/replay.ts'
import { Sentences } from '../local/Sentences.tsx'
import { FINISH, lastAction, LastLine } from '../ui/CoachForms.tsx'
import { Link } from 'react-router'
import { sample } from '../content.ts'
import { Reveal } from '../reveal/Reveal.tsx'
import { before, world } from '../story/example.ts'
import { Shell } from '../ui/Shell.tsx'
import { StepShell } from '../ui/StepShell.tsx'
import { ExampleAnswers, RoundScenes } from '../ui/SourceTag.tsx'
import { CopyRound } from '../local/CopyRound.tsx'
import { RecordedResult } from '../local/RecordedResult.tsx'
import { Reword } from '../local/Reword.tsx'
import { CardView } from '../reveal/CardView.tsx'
import { Compare } from '../reveal/Compare.tsx'

// A new round may be on another map. Have its page here before anybody can press the button, also without a connection.
if (!selected) void OtherMaps.first().catch(() => { /* That page asks again. */ })

export function Example() {
  return <Shell tone="night" title="Made-up example" loops>
    <RoundScenes.Provider value={sample.scenes}>
      <Reveal world={world} shown={before} group={<b>Made-up example. "{before.wording}"</b>}
        action={<Link className="button" to="/">Try it yourself</Link>} />
    </RoundScenes.Provider>
  </Shell>
}

// Every count names its total. A line that grazes the spot could be read either way, so say nothing then.
export function oldPaths({ answers, reading }: Pick<Shown, 'answers' | 'reading'>) {
  if (!answers.length) return 'Nobody answered.'
  const paths = answers.filter(a => !a.hold)
  if (!paths.length) return 'Everyone who answered stayed put.'
  if (!reading.sure) return ''
  const around = paths.filter(a => reading.arrivals.some(r => r.seat === a.seat && r.at === null)).length
  if (paths.length === 1) return around ? 'The only path went around that spot.' : 'The only path went into that spot.'
  return `${around} of ${paths.length} paths went around that spot.`
}

type Props = StepProps & {
  context: string
  startOver: ReactNode
}

export function After(props: Props) {
  const { together = false, room, mine, side, coach, fault, saved, tell, show, restart, onRead, context, startOver } = props
  const example = useContext(ExampleAnswers)
  const roundId = room.now.id
  const shown = room.shown.at(-1)
  const { world } = room.content
  const source = room.recordings?.[roundId]
  const madeUpRound = world.madeUp && !!room.recordings
  const alone = !room.passing && !source

  useEffect(() => {
    if (shown && takeResult(room) && !example) rememberSentence(room.id, scored(shown, source))
  }, [room, shown, source, example])
  const revise: ReadRound = (id, choice) => {
    const next = readRound(room, id, choice)
    if (next === room) return
    if (!example) reviseSentence(next.shown.at(-1)!)
    onRead(next)
  }

  if (coach.phase === 'writing' && shown) return (
    <StepShell saved={saved} madeUpRound={madeUpRound} context={context} tone="sky" title="Change the words" loops>
      <Reword recorded={room.recordings?.[shown.id] ? rewrites(room).map(({ wording, sceneId }) => ({ wording, sceneId })) : undefined}
        world={world} slot={example ? '' : `duck-words-${room.id}-${shown.sealHash}`}
        old={scored(shown, room.recordings?.[shown.id])} rounds={room.shown.map(s => scored(s, room.recordings?.[s.id]))}
        fault={fault} busy={false} onGo={(wording, goals) => tell('coach', { type: 'seal', roundId, wording, goals })} />
    </StepShell>
  )
  if (coach.phase === 'revealed') {
    const { now, before, control } = coach
    const full = room.shown.length >= MAX_ROUNDS || (recordOf(room).similarId === now.scene.id && !rewrites(room).length)
    const last = lastAction(now, !!source)
    const next = () => tell('coach', { type: 'next', roundId: now.id })
    const action = <>
      {fault && <p className="fault m-0" role="alert">{fault}</p>}
      {before
        ? <button type="button" className="button main-button" onClick={() => show('compare')}>Put both side by side</button>
        : !full && <button type="button" className="button main-button" onClick={next}>Change the words</button>}
    </>
    if (side === 'last') return <StepShell saved={saved} madeUpRound={madeUpRound} context={source ? runLabel(source) : context} tone="sky" title={last === FINISH ? FINISH : 'The last line'} loops><LastLine world={world} slot={example ? '' : `duck-line-${room.id}-${now.sealHash}`} shown={now} redo={room.redo} recorded={!!source} fault={fault} busy={false} onBack={() => show('')} onGo={(line) => tell('coach', { type: 'finish', roundId, ...line })} /></StepShell>
    if (side === 'compare' && before) return (
      <StepShell saved={saved} madeUpRound={madeUpRound} context={context} tone="sky" title="Side by side" loops>
        <Compare world={world} now={now} before={before} control={control} alone={!room.passing} recordings={room.recordings}>
          {full && <p className="m-0 self-center">That was the last round.</p>}
          <button type="button" className="button" onClick={() => show('last')}>{last}</button>
          {!full && <button type="button" className="toggle" onClick={next}>Change the words again</button>}
        </Compare>
      </StepShell>
    )
    const more = <>
      {before && !source && <p className="m-0">You marked these answers. {now.goals.map(g => GOALS.find(x => x.goal.who === g.who && x.goal.how === g.how)?.say ?? g.how).join('. ')}.</p>}
      {oldSetup(now.habit) ? <div className="grid gap-1">
        <p className="m-0">Earlier, {share(now.habit.early)}, {dates(now.habit.early)}.</p>
        <p className="m-0">{habitLine(now.habit)}</p>
        {oldPaths(now) && <b>{oldPaths(now)}</b>}
      </div> : <p className="m-0">{habitLine(context ? { ...now.habit, team: 'We' } : now.habit)}</p>}
      <button type="button" className="toggle justify-self-start" onClick={() => show('last')}>{FINISH}</button>
      {!example && <Sentences habit={now.habit} />}
    </>
    return (
      <StepShell saved={saved} madeUpRound={madeUpRound} context={context} tone="night" title="The arrows" loops>
        {source
          ? <RecordedResult together={together} world={world} shown={now} source={source} mine={mine} action={action}>{more}</RecordedResult>
          : <Reveal onRead={revise} key={now.sealHash} world={world} shown={now} alone={alone} sawBefore={room.shown.slice(0, -1).some((s) => s.scene.id === now.scene.id)} action={action}>{more}</Reveal>}
        {startOver}
      </StepShell>
    )
  }
  if (coach.phase === 'finished' && shown) {
    const other = anotherHabit(room.habitId)
    const canShare = !example && !together && shareable(room)
    return (
      <StepShell saved={saved} madeUpRound={madeUpRound} tone="night" title="The answer" loops>
        <CardView world={world} roomId={room.id} line={coach.line} card={coach.card} shown={shown} alone={alone} canShare={canShare}
          recording={source && { ...source, wording: shown.wording, comparison: mine && countLine(shown, mine) }}>
          {canShare && <CopyRound room={room} />}
          {!example && !together && <NextRound room={room} tell={tell} />}
          {together ? <button type="button" className="toggle" onClick={() => restart()}>Start over</button>
            : other && <button type="button" className="toggle" onClick={() => restart('/?habit=' + encodeURIComponent(other))}>Another team</button>}
        </CardView>
      </StepShell>
    )
  }
  return null
}
