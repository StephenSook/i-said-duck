import { Component, type ReactNode } from 'react'

/** When a page breaks or does not load. The sentence and the arrow are kept in the tab, so trying again brings them back. */
export class Broken extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  override render() {
    if (!this.state.broken) return this.props.children
    return (
      <main className="min-h-screen bg-pale-sky p-4 md:p-12">
        <div className="card grid max-w-[34rem] gap-4">
          <h1 className="title title-lg" style={{ '--lines': 2 } as React.CSSProperties}>This page did not load</h1>
          <p className="m-0">Your sentence and your arrow are still in this tab.</p>
          <button type="button" className="button justify-self-start" onClick={() => location.reload()}>Try again</button>
        </div>
      </main>
    )
  }
}
