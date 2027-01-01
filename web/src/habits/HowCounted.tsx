import { useRef } from 'react'
import * as rule from './rule.ts'

/** The rule in plain words. The numbers come from rule.ts, and a test compares them with docs/METHOD.md. */
export function HowCounted({ chosen }: { chosen?: boolean }) {
  const sheet = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      {/* A press in Safari does not focus the button, so the sheet would not know where to go back to. */}
      <button ref={trigger} type="button" className="button quiet" onClick={() => { trigger.current?.focus({ preventScroll: true }); sheet.current?.showModal() }}>How this was counted</button>
      <dialog ref={sheet} className="hb-sheet" aria-labelledby="hb-how" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <div>
          <header><h2 id="hb-how">How this was counted</h2><button type="button" className="toggle" onClick={() => sheet.current?.close()}>Close</button></header>
          <p>A match has many rounds. Each player picks a character called an agent. An ability is something that character can do, like set a trap.</p>
          <p>We count rounds on this map and side with that agent, even if the team never used the ability.</p>
          <p>If the usual first use at the spot is after 40 seconds, we count only rounds that lasted that long.</p>
          <p>A patch is a version of the game. The line-up lists the characters on the team.</p>
          <p>We put matches with that agent in order. The newest third is "later". The rest is "first".</p>
          <p>In the first matches we find their busiest spot. A round is a yes if they used it within {rule.METRES} metres of there. Only the first use at the spot sets the time group. Other teams count only before the later matches.</p>
          <h3>It is a habit when</h3>
          <ul>
            <li>we have {rule.EARLY_ROUNDS} rounds or more, from {rule.EARLY_MATCHES} matches or more</li>
            <li>we have {rule.LATER_ROUNDS} later rounds or more</li>
            <li>they did it in {rule.OFTEN}% of the first rounds or more</li>
            <li>they did it at least twice as often as other teams</li>
          </ul>
          <h3>Does it still hold?</h3>
          <ul>
            <li><b>Still there:</b> {rule.OFTEN}% or more of the later rounds, and still twice the others.</li>
            <li><b>Mostly gone:</b> {rule.GONE}% or less.</li>
            <li><b>Not clear:</b> all other results.</li>
          </ul>
          <h3>What attackers used nearby</h3>
          <p>We count uses from the start until the plant. Within {rule.ANSWER_CLOSE} metres, any direction counts. Up to {rule.ANSWER_METRES} metres away, aim must be within {rule.ANSWER_DEGREES} degrees.</p>
          <p>We need {rule.ANSWER_ROUNDS} rounds across at least {rule.ANSWER_MATCHES} matches in the same time group. We cannot tell why they used it.</p>
          <h3>Operator and Odin</h3>
          <p>We compare positions in two parts of the first {rule.WEAPON_SECONDS} seconds. A gap over {rule.MOVED} metres counts as a move. One round can count in both parts.</p>
          <h3>What we cannot say</h3>
          {chosen && <p>We chose these examples after we saw the results, so they are not typical.</p>}
          <p>We see where the player stood. Any dashed landing ring is our estimate. A habit describes past rounds.</p>
        </div>
      </dialog>
    </>
  )
}
