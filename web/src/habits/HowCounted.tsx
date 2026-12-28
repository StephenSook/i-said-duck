import { useRef } from 'react'
import * as rule from './rule.ts'

/** The rule in plain words. The numbers come from rule.ts, and a test compares them with docs/METHOD.md. */
export function HowCounted() {
  const sheet = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      {/* A press in Safari does not focus the button, so the sheet would not know where to go back to. */}
      <button ref={trigger} type="button" className="button quiet" onClick={() => { trigger.current?.focus({ preventScroll: true }); sheet.current?.showModal() }}>How this was counted</button>
      <dialog ref={sheet} className="hb-sheet" aria-labelledby="hb-how" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <div>
          <header><h2 id="hb-how">How this was counted</h2><button type="button" className="button" onClick={() => sheet.current?.close()}>Close</button></header>
          <p>A match has many rounds. Each player picks a character called an agent. An ability is something that character can do, like set a trap.</p>
          <p>We count rounds on this map and side with that agent, even if the team never used the ability.</p>
          <p>If they usually set it after 40 seconds, the round must last until that usual time.</p>
          <p>A patch is a version of the game. The line-up lists the characters on the team.</p>
          <p>We put their matches in order. The newest third is "later". The rest is "first".</p>
          <p>In the first matches we find their busiest spot. A round is a yes if they used it within {rule.METRES} metres of there. The spot never moves after that.</p>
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
            <li><b>Not clear:</b> everything between.</li>
          </ul>
          <h3>What attackers did about it</h3>
          <p>An ability used from up to {rule.ANSWER_METRES} metres away and aimed at the spot, in {rule.ANSWER_ROUNDS} rounds of {rule.ANSWER_MATCHES} matches or more. We do not know if it worked.</p>
          <h3>Operator and Odin</h3>
          <p>These are weapons. We count where the player stood in the first {rule.WEAPON_SECONDS} seconds. Moved means more than {rule.MOVED} metres.</p>
          <h3>What we cannot say</h3>
          <p>We see where the player stood, not where a throw came down. A habit says what they did. It does not say what they will do next.</p>
        </div>
      </dialog>
    </>
  )
}
