import { Link } from 'react-router'
import { Shell } from '../ui/Shell.tsx'

export function How() {
  return (
    <Shell tone="paper" title="How it works">
      <h1 className="title title-lg">How it works</h1>
      <div className="grid max-w-[65ch] gap-6">
        <section><h2 className="mb-1 text-2xl font-black">Who reaches the spot?</h2><p className="m-0">Each arrow has a path and a leave time. We turn the path into seconds at a normal running speed, then check who stands in the spot before the entry comes. We shake every arrow by a finger's width 1,000 times. If that changes the answer, we say "Too close to call".</p></section>
        <section><h2 className="mb-1 text-2xl font-black">Can anyone peek early?</h2><p className="m-0">In this browser, one function decides what each screen may see. Tests read every screen before the reveal and look for another player's arrow, the coach's good answers and the later count.</p></section>
        <section><h2 className="mb-1 text-2xl font-black">Is this habit real?</h2><p className="m-0">We count one team, on one map, on one side, in every round where they could have done it. Then we count again in later matches. This copy uses made-up counts to show how that works.</p></section>
        <section><h2 className="mb-1 text-2xl font-black">What we do not claim</h2><p className="m-0">Arrows show what a player would do, not what a player understood. We test the words, not the movement. Nobody has answered these rounds yet except you.</p></section>
      </div>
    </Shell>
  )
}

export function NotFound() {
  return (
    <Shell tone="mint" title="Page not found">
      <h1 className="title title-xl" style={{ '--lines': 2 } as React.CSSProperties}>Nobody went here</h1>
      <Link to="/" className="button">Back to the first page</Link>
    </Shell>
  )
}
