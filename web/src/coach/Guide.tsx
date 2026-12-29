import './guide.css'

export function Guide() {
  return <details className="card codes" data-guide="">
    <summary>First session guide</summary>
    <div className="grid max-w-prose gap-3">
      <p className="m-0">Have five phones, a laptop, Wi-Fi and one call ready. Use a live room. If the room only works in this browser, use Together and pass the laptop.</p>
      <ol className="m-0 grid list-decimal gap-3 pl-6">
        <li><b>2 min. Join.</b> Give each phone a different seat code. "Scan your code. Keep this tab open."</li>
        <li><b>2 min. Pick a habit.</b> Write your call. Mark the answers you would accept. Lock the words. "Read the call in silence."</li>
        <li><b>3 min. Draw.</b> "Draw your own path. Set when you leave. Lock it. Tap the word you acted on."</li>
        <li><b>4 min. Show the arrows.</b> "What did the words leave open?" Change the words. Try the next round and compare.</li>
        <li><b>2 min. Make the card.</b> "Who does what, when? When do we skip it?" Read the last line aloud. Save the card. Put it away before the match.</li>
      </ol>
      <p className="m-0"><b>Phone drops out?</b> Reconnect in the same tab. Check the lock. After 30 seconds, show the answers you have. Leave missing seats empty.</p>
      <button className="button justify-self-start print:hidden" type="button" onClick={() => print()}>Print guide</button>
    </div>
  </details>
}
